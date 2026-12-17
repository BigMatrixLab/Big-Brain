import type { VoiceChannel, VoiceChatMessage, VoicePresenceEvent, VoiceRoomState as RoomStateType, VoiceDevice, VoiceLineEvent, VoicePerson, VoiceRoomAccess, VoiceRoomEvent, VoiceRoomState, VoiceRoomSummary } from "@big-brain/types";
import { ApiError } from "../errors";
import { people as mockPeople, personRef, projectSeeds } from "../mock/fixtures";
import { conflict, invalid, mockList, mockRead, mockWrite, notFound, viewer } from "../mock/transport";
import { CHANNEL_SEEDS } from "./chat";
import type { VoiceApi } from "./voice";
import { mockGuestIdentity, mockGuestName } from "./guest-meetings-mock";
import { voiceChannelCategory } from "@big-brain/shared";
import { mockVoiceCategory } from "./chat-categories-mock";
import { CHANNEL_ROOMS_MOVED, access, addChannel, canSeeChannel, findChannel, invitedToMeeting, projectNameOf, removeChannel, resetMockChannels, visibleChannels } from "./voice-mock-access";
import type { VoiceChannelSeed } from "./voice-channels-seed";

/*
 * Mock voice: rooms in memory with demo people already inside, so the dock,
 * the room, the watching view and the fan work without Cloudflare or media.
 * The media side is faked in apps/web (mock transport). Access rules are in
 * voice-mock-access.ts. Demo voice channels:
 *  - Bangla NLP Corpus: Tahmina live (Text and detail), Ayesha on camera, Nadia muted.
 *  - Scriptor: Farhan speaking, Imran.
 *  - Solutions lounge (everyone): Tanvir on his phone (try the two-device notice as Tanvir).
 */

interface MockRoom {
  state: VoiceRoomState;
  enabled: boolean;
}

const rooms = new Map<string, MockRoom>();
/** Voice channels' chats, deleted when the room empties (same rule as the VoiceRoom Durable Object). */
const chats = new Map<string, VoiceChatMessage[]>();
const roomListeners = new Map<string, Set<(event: VoiceRoomEvent) => void>>();
const lineListeners = new Set<(event: VoiceLineEvent) => void>();
const presenceListeners = new Set<(event: VoicePresenceEvent) => void>();
let doNotDisturb = false;
let speakTimer: ReturnType<typeof setInterval> | undefined;

/** Tests: forget every room. */
export function resetMockVoice(): void {
  rooms.clear();
  chats.clear();
  roomListeners.clear();
  resetMockChannels();
  doNotDisturb = false;
}

const meId = (): string => mockGuestIdentity()?.id ?? viewer().id;

const vp = (id: string): VoicePerson => {
  if (id.startsWith("gst_")) return { id, name: mockGuestName(id) ?? "Guest" };
  const p = personRef(id);
  return { id: p.id, name: p.name, ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}) };
};

function device(userId: string, deviceId: string, extra: Partial<VoiceDevice> = {}): VoiceDevice {
  const kind = extra.kind ?? "laptop";
  return {
    deviceId,
    userId,
    kind,
    label: kind === "phone" ? "Phone" : kind === "tablet" ? "Tablet" : kind === "desktop" ? "Desktop" : "Laptop",
    muted: false,
    deafened: false,
    soundElsewhere: false,
    camera: false,
    sharing: null,
    speaking: false,
    status: "online",
    connected: true,
    tracks: [{ name: "mic", kind: "mic" }],
    joinedAt: new Date(Date.now() - 24 * 60_000).toISOString(),
    ...extra,
  };
}

const DEMO: Record<string, VoiceDevice[]> = {
  lng_bangla_nlp: [
    device("usr_tahmina", "demo-tahmina", { speaking: true, sharing: { mode: "detail", audio: false }, tracks: [{ name: "mic", kind: "mic" }, { name: "screen", kind: "screen" }] }),
    device("usr_ayesha", "demo-ayesha", { camera: true, tracks: [{ name: "mic", kind: "mic" }, { name: "camera", kind: "camera" }] }),
    device("usr_nadia", "demo-nadia", { muted: true }),
  ],
  lng_scriptor: [device("usr_farhan", "demo-farhan", { speaking: true }), device("usr_imran", "demo-imran")],
  lng_solutions: [device("usr_tanvir", "demo-tanvir-phone", { kind: "phone" })],
};

function roomOf(roomId: string): MockRoom {
  const a = access(roomId);
  let room = rooms.get(roomId);
  if (!room) {
    const devices = (DEMO[roomId] ?? []).map((d) => ({ ...d }));
    room = {
      enabled: a.defaultOn,
      state: {
        roomId,
        kind: a.kind,
        name: a.name,
        mode: "voice",
        conversationId: a.conversationId,
        projectId: a.projectId,
        startedAt: devices.length > 0 ? new Date(Date.now() - 24 * 60_000).toISOString() : null,
        people: [...new Set(devices.map((d) => d.userId))].map(vp),
        devices,
        ring: null,
        stage: false,
        speakerIds: [],
        hands: [],
      },
    };
    rooms.set(roomId, room);
  }
  room.state.name = a.name;
  return room;
}

function summary(roomId: string): VoiceRoomSummary {
  const a = access(roomId);
  const room = roomOf(roomId);
  const { state } = room;
  const enabled = room.enabled && !a.moved;
  return {
    roomId,
    kind: a.kind,
    name: a.name,
    enabled,
    mode: state.mode,
    conversationId: a.conversationId,
    canManage: a.canManage,
    canModerate: a.canModerate,
    canInvite: a.canInvite,
    people: enabled
      ? state.people.map((p) => {
          const mine = state.devices.filter((d) => d.userId === p.id);
          return { ...p, speaking: mine.some((d) => d.speaking), muted: mine.filter((d) => !d.soundElsewhere).every((d) => d.muted), camera: mine.some((d) => d.camera), sharing: mine.some((d) => !!d.sharing), devices: mine.length };
        })
      : [],
  };
}

/** A meeting room's access, as the API answers it. */
function accessOf(c: VoiceChannelSeed): VoiceRoomAccess {
  const refs = (ids: string[] | undefined) => (ids ?? []).map((id) => personRef(id)).sort((a, b) => a.name.localeCompare(b.name));
  return {
    roomId: c.id,
    audience: c.inviteOnly ? "people" : c.projectId ? "project" : (c.entityScope ?? "everyone"),
    projectId: c.projectId,
    projectName: projectNameOf(c),
    allowed: refs(c.inviteOnly ? c.allowed : []),
    blocked: refs(c.blocked),
    cannotBlockIds: [...new Set([viewer().id, ...mockPeople.filter((p) => p.level === "superadmin").map((p) => p.id)])],
  };
}

function channelOf(id: string): VoiceChannel {
  const c = findChannel(id);
  if (!c) notFound("That voice channel");
  const s = summary(id);
  const placed = mockVoiceCategory(c.id, voiceChannelCategory(c), c.position);
  return { id: c.id, name: c.name, projectId: c.projectId, projectName: projectNameOf(c), entityScope: c.entityScope, position: placed.position, categoryId: placed.categoryId, meeting: null, enabled: s.enabled, mode: s.mode, inviteOnly: !!c.inviteOnly, summary: s };
}

function emit(roomId: string, event: VoiceRoomEvent = { type: "room", room: structuredClone(roomOf(roomId).state) }): void {
  for (const listener of roomListeners.get(roomId) ?? []) setTimeout(() => listener(structuredClone(event)), 0);
  // The presence socket hears about the room too (who, muted, live, speaking), like the API's voice directory.
  if (presenceListeners.size > 0 && (event.type === "room" || event.type === "speaking")) {
    const people = summary(roomId).people;
    for (const listener of presenceListeners) setTimeout(() => listener({ type: "presence", rooms: { [roomId]: structuredClone(people) } }), 0);
  }
}

/** On a stage only speakers may talk. */
function canTalkIn(state: RoomStateType, userId: string): boolean {
  return !state.stage || state.speakerIds.includes(userId);
}

/** A room's chat. The demo rooms start with a line or two from the people already talking. */
function chatOf(roomId: string): VoiceChatMessage[] {
  let log = chats.get(roomId);
  if (!log) {
    const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    log =
      roomId === "lng_bangla_nlp"
        ? [
            { id: "vcm-demo-1", userId: "usr_tahmina", name: vp("usr_tahmina").name, text: "Sharing the corpus dashboard now. Shout if it is too small.", at: at(6) },
            { id: "vcm-demo-2", userId: "usr_ayesha", name: vp("usr_ayesha").name, text: "Readable here. The tagging numbers look right.", at: at(4) },
          ]
        : [];
    chats.set(roomId, log);
  }
  return log;
}

function syncPeople(state: VoiceRoomState): void {
  const ids = [...new Set(state.devices.map((d) => d.userId))];
  state.people = ids.map((id) => state.people.find((p) => p.id === id) ?? vp(id));
  if (state.devices.length === 0) {
    state.startedAt = null;
    chats.delete(state.roomId);
    state.stage = false;
    state.speakerIds = [];
  } else state.startedAt ??= new Date().toISOString();
  state.hands = state.hands.filter((h) => ids.includes(h.userId));
  state.speakerIds = state.speakerIds.filter((id) => ids.includes(id));
}

/** Demo speakers take turns while someone is connected, so the speaking ring moves. */
function startDemoSpeaking(): void {
  if (speakTimer) return;
  speakTimer = setInterval(() => {
    for (const [roomId, room] of rooms) {
      if (!roomListeners.get(roomId)?.size) continue;
      for (const d of room.state.devices) {
        if (!d.deviceId.startsWith("demo-") || d.muted || d.soundElsewhere) continue;
        if (Math.random() < 0.35) {
          d.speaking = !d.speaking;
          emit(roomId, { type: "speaking", deviceId: d.deviceId, speaking: d.speaking });
        }
      }
    }
  }, 2500);
}

/** Dev and e2e: the viewer "joins on their phone" in a room they are in on this device. */
export function mockJoinFromPhone(roomId: string): void {
  const room = roomOf(roomId);
  const me = meId();
  for (const d of room.state.devices) if (d.userId === me) d.soundElsewhere = true;
  room.state.devices.push(device(me, `demo-phone-${Date.now()}`, { kind: "phone", joinedAt: new Date().toISOString() }));
  emit(roomId);
}

/** Dev and e2e: someone calls the viewer. */
export function mockIncomingCall(callerId = "usr_nadia", video = false): void {
  const dm = CHANNEL_SEEDS.find((c) => c.kind === "dm" && c.memberIds?.includes(viewer().id) && c.memberIds.includes(callerId));
  const roomId = dm?.id ?? "dm_misbah_nadia";
  const event: VoiceLineEvent = { type: "ring", roomId, conversationId: roomId, caller: vp(callerId), video, startedAt: new Date().toISOString() };
  for (const listener of lineListeners) listener(event);
}

export function mockVoiceApi(): VoiceApi {
  return {
    status: () => mockRead(() => ({ configured: true, setupUrl: null, doNotDisturb })),
    // DM calls and huddles in the conversations the viewer can read.
    rooms: (ids) =>
      mockList(
        () =>
          ids.flatMap((id) => {
            try {
              return access(id).kind === "lounge" ? [] : [summary(id)];
            } catch {
              return [];
            }
          }),
        () => [],
      ),
    channels: () => mockList(() => visibleChannels().map((c) => channelOf(c.id)), () => []),
    createChannel: (input) => mockWrite(() => channelOf(addChannel(input).id)),
    deleteChannel: (id) =>
      mockWrite(() => {
        removeChannel(id);
        rooms.delete(id);
      }),
    lounges: () => mockList(() => visibleChannels().map((c) => summary(c.id)), () => []),
    createLounge: (name) => mockWrite(() => summary(addChannel({ name }).id)),
    deleteLounge: (id) =>
      mockWrite(() => {
        removeChannel(id);
        rooms.delete(id);
      }),
    room: (id) =>
      mockRead(() => {
        const a = access(id);
        const room = roomOf(id);
        const joinProblem = a.moved
          ? CHANNEL_ROOMS_MOVED
          : !a.canUse
            ? "You cannot post here, so you cannot join its room."
            : room.enabled
              ? null
              : "This voice channel is switched off. An Admin can switch it on.";
        return { summary: summary(id), room: room.state, joinProblem };
      }),
    updateRoom: (id, patch) =>
      mockWrite(() => {
        const a = access(id);
        if (a.moved) invalid(CHANNEL_ROOMS_MOVED);
        if (!a.canManage || a.kind !== "lounge") throw new ApiError("forbidden", "Only Admins and Superadmins change voice channel settings.", 403);
        const room = roomOf(id);
        const channel = findChannel(id);
        if (channel && patch.name !== undefined) channel.name = patch.name.trim();
        if (channel && patch.position !== undefined) channel.position = patch.position;
        if (patch.enabled !== undefined) room.enabled = patch.enabled;
        if (patch.mode) room.state.mode = patch.mode;
        if (patch.enabled === false) room.state.devices = [];
        syncPeople(room.state);
        emit(id);
        return summary(id);
      }),
    roomAccess: (id) =>
      mockRead(() => {
        const a = access(id);
        const channel = findChannel(id);
        if (!a.canManage || !channel) throw new ApiError("forbidden", "Only Admins and Superadmins see who may use a meeting room.", 403);
        return accessOf(channel);
      }),
    setRoomAccess: (id, input) =>
      mockWrite(() => {
        const a = access(id);
        const channel = findChannel(id);
        if (!a.canManage || !channel) throw new ApiError("forbidden", "Only Admins and Superadmins change who may use a meeting room.", 403);
        const allowed = input.audience === "people" ? [...new Set(input.allowedIds)] : [];
        const blocked = [...new Set(input.blockedIds)];
        if (input.audience === "project" && !input.projectId) invalid("Choose the project.");
        if (input.audience === "people" && allowed.length === 0) invalid("Choose at least one person who may join.");
        if (allowed.some((u) => blocked.includes(u))) invalid("Someone cannot be both allowed and blocked.");
        const everyone = [...allowed, ...blocked].map((u) => mockPeople.find((p) => p.id === u));
        if (everyone.some((p) => !p)) notFound("One of those people");
        if (blocked.some((u) => mockPeople.find((p) => p.id === u)?.level === "superadmin")) invalid("Superadmins cannot be blocked from a meeting room.");
        if (blocked.includes(viewer().id)) invalid("You cannot block yourself.");
        if (input.audience === "everyone") Object.assign(channel, { projectId: null, entityScope: null });
        else if (input.audience === "solutions" || input.audience === "lab") Object.assign(channel, { projectId: null, entityScope: input.audience });
        else if (input.audience === "project") {
          const project = projectSeeds.find((p) => p.id === input.projectId);
          if (!project) notFound("That project");
          Object.assign(channel, { projectId: project.id, entityScope: project.entityId });
        }
        Object.assign(channel, { inviteOnly: input.audience === "people", allowed, blocked });
        // Anyone inside who may no longer use the room leaves it now.
        const room = roomOf(id);
        room.state.devices = room.state.devices.filter((d) => {
          const person = mockPeople.find((p) => p.id === d.userId);
          return !person || d.userId === viewer().id || canSeeChannel(channel, person);
        });
        syncPeople(room.state);
        emit(id);
        return accessOf(channel);
      }),
    join: (id, input) =>
      mockWrite(() => {
        const a = access(id);
        if (a.moved) invalid(CHANNEL_ROOMS_MOVED);
        const room = roomOf(id);
        if (!a.canUse) throw new ApiError("forbidden", "You cannot post here, so you cannot join its room.", 403);
        if (!room.enabled) conflict("This voice channel is switched off. An Admin can switch it on.");
        const me = meId();
        room.state.devices = room.state.devices.filter((d) => d.deviceId !== input.deviceId);
        const handedOff: string[] = [];
        for (const d of room.state.devices) {
          if (d.userId !== me || d.soundElsewhere) continue;
          d.soundElsewhere = true;
          d.speaking = false;
          handedOff.push(d.deviceId);
        }
        room.state.devices.push(device(me, input.deviceId, { kind: input.kind, muted: input.muted || !canTalkIn(room.state, me), status: input.status, tracks: [], joinedAt: new Date().toISOString() }));
        syncPeople(room.state);
        emit(id);
        return { room: room.state, deviceId: input.deviceId, sessionId: `mock-${input.deviceId}`, iceServers: [], socketToken: "mock", handedOff };
      }),
    leaveOnUnload: () => undefined,
    leave: (id, deviceId, everywhere = false) =>
      mockWrite(() => {
        const room = roomOf(id);
        const me = meId();
        room.state.devices = room.state.devices.filter((d) => (everywhere ? d.userId !== me : d.deviceId !== deviceId));
        const mine = room.state.devices.filter((d) => d.userId === me);
        if (mine.length > 0 && mine.every((d) => d.soundElsewhere)) (mine[mine.length - 1] as VoiceDevice).soundElsewhere = false;
        syncPeople(room.state);
        emit(id);
      }),
    publish: (id, s, _offer, tracks) =>
      mockWrite(() => {
        const d = roomOf(id).state.devices.find((x) => x.deviceId === s.deviceId);
        if (d) d.tracks = [...d.tracks.filter((t) => !tracks.some((n) => n.name === t.name)), ...tracks.map((t) => ({ name: t.name, kind: t.name }))];
        emit(id);
        return { type: "answer" as const, sdp: "mock" };
      }),
    pull: (_id, _s, tracks) => mockWrite(() => ({ offer: null, tracks: tracks.map((t, i) => ({ deviceId: t.deviceId, name: t.name, mid: String(i), problem: null })) })),
    renegotiate: () => mockWrite(() => undefined),
    closeTracks: (id, s, _mids, unpublish) =>
      mockWrite(() => {
        const d = roomOf(id).state.devices.find((x) => x.deviceId === s.deviceId);
        if (d) d.tracks = d.tracks.filter((t) => !unpublish.includes(t.kind));
        emit(id);
        return null;
      }),
    setLayer: () => mockWrite(() => undefined),
    invite: (id, userId) =>
      mockWrite(() => {
        if (!access(id).canInvite) throw new ApiError("forbidden", "Only the project's Leads and Overseer, Admins and Superadmins can invite someone into this meeting.", 403);
        if (roomOf(id).state.people.length === 0) conflict("Start the meeting first, then invite people into it.");
        const set = invitedToMeeting.get(id) ?? new Set<string>();
        set.add(userId);
        invitedToMeeting.set(id, set);
      }),
    moderate: (id, action, userId, toRoomId) =>
      mockWrite(() => {
        if (!access(id).canModerate) throw new ApiError("forbidden", "Only Admins, Superadmins and the project's lead moderate this room.", 403);
        const room = roomOf(id);
        const theirs = room.state.devices.filter((d) => d.userId === userId);
        if (theirs.length === 0) notFound("That person");
        if (action === "move" && room.state.kind !== "lounge") invalid("People can be moved only out of a meeting room.");
        if (action === "move" && (!toRoomId || toRoomId === id || !findChannel(toRoomId))) invalid("Move people to a voice channel that is switched on.");
        if (action === "stop_share" && !theirs.some((d) => d.sharing)) conflict("They are not sharing their screen.");
        if (action === "mute") for (const d of theirs) Object.assign(d, { muted: true, speaking: false });
        else if (action === "stop_share") for (const d of theirs) Object.assign(d, { sharing: null, tracks: d.tracks.filter((t) => t.name !== "screen" && t.name !== "screen_audio") });
        else room.state.devices = room.state.devices.filter((d) => d.userId !== userId);
        syncPeople(room.state);
        emit(id);
      }),
    call: (conversationId, video) =>
      mockWrite(() => {
        const room = roomOf(conversationId);
        if (room.state.kind !== "dm") throw new ApiError("invalid_input", "Calls ring only in direct messages. Join a voice channel instead.", 400);
        const others = room.state.name ? (CHANNEL_SEEDS.find((c) => c.id === conversationId)?.memberIds ?? []).filter((id) => id !== viewer().id) : [];
        room.state.ring = { callerId: viewer().id, pendingIds: others, declinedIds: [], video, startedAt: new Date().toISOString() };
        emit(conversationId);
        return { room: room.state, ringing: others, doNotDisturb: [] };
      }),
    answer: (id) =>
      mockWrite(() => {
        roomOf(id).state.ring = null;
        for (const l of lineListeners) l({ type: "ring_ended", roomId: id, reason: "answered" });
      }),
    decline: (id) =>
      mockWrite(() => {
        roomOf(id).state.ring = null;
        for (const l of lineListeners) l({ type: "ring_ended", roomId: id, reason: "declined" });
      }),
    cancelCall: (id) =>
      mockWrite(() => {
        roomOf(id).state.ring = null;
        emit(id);
      }),
    setDoNotDisturb: (on) =>
      mockWrite(() => {
        doNotDisturb = on;
        return on;
      }),
    connectRoom: (id, deviceId, _token, handlers) => {
      const listener = (event: VoiceRoomEvent) => handlers.onEvent(event);
      const set = roomListeners.get(id) ?? new Set();
      set.add(listener);
      roomListeners.set(id, set);
      setTimeout(() => {
        handlers.onStatus("open");
        emit(id);
        if (rooms.get(id)?.state.kind === "lounge") handlers.onEvent({ type: "chat_history", messages: structuredClone(chatOf(id)) });
      }, 0);
      startDemoSpeaking();
      return {
        send: (message) => {
          const room = rooms.get(id);
          const d = room?.state.devices.find((x) => x.deviceId === deviceId);
          if (!room || !d) return;
          if (message.type === "speaking") {
            if (d.muted || d.soundElsewhere || d.speaking === message.speaking) return;
            d.speaking = message.speaking;
            emit(id, { type: "speaking", deviceId, speaking: message.speaking });
            return;
          }
          if (message.type === "state") {
            const { type: _t, ...patch } = message;
            // On a stage the audience cannot unmute; the room says so by sending the state back.
            if (patch.muted === false && !canTalkIn(room.state, d.userId)) delete patch.muted;
            Object.assign(d, patch);
            if (patch.deafened) d.muted = true;
            if (d.muted) d.speaking = false;
          } else if (message.type === "take_sound") {
            for (const other of room.state.devices) if (other.userId === d.userId) other.soundElsewhere = other.deviceId !== deviceId;
          } else if (message.type === "sound") {
            emit(id, { type: "sound", deviceId, userId: d.userId, soundId: message.soundId });
            return;
          } else if (message.type === "hand") {
            const up = room.state.hands.some((h) => h.userId === d.userId);
            if (message.raised === up) return;
            room.state.hands = message.raised ? [...room.state.hands, { userId: d.userId, at: new Date().toISOString() }] : room.state.hands.filter((h) => h.userId !== d.userId);
          } else if (message.type === "chat") {
            const text = message.text.trim();
            if (room.state.kind !== "lounge" || !text || text.length > 500) return;
            const person = room.state.people.find((p) => p.id === d.userId) ?? vp(d.userId);
            const chat: VoiceChatMessage = { id: `vcm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, userId: d.userId, name: person.name, ...(person.avatarUrl ? { avatarUrl: person.avatarUrl } : {}), text, at: new Date().toISOString() };
            chats.set(id, [...chatOf(id), chat].slice(-200));
            emit(id, { type: "chat", message: chat });
            return;
          }
          emit(id);
        },
        close: () => {
          set.delete(listener);
        },
      };
    },
    connectLine: (onEvent) => {
      lineListeners.add(onEvent);
      return () => lineListeners.delete(onEvent);
    },
    connectPresence: (onEvent) => {
      presenceListeners.add(onEvent);
      const ids = [...visibleChannels().map((c) => c.id), ...CHANNEL_SEEDS.filter((c) => c.kind === "dm" && c.memberIds?.includes(viewer().id)).map((c) => c.id)];
      setTimeout(() => {
        const roomsNow: Record<string, ReturnType<typeof summary>["people"]> = {};
        for (const id of ids) {
          try {
            roomsNow[id] = summary(id).people;
          } catch {
            // Not a room the viewer can use.
          }
        }
        onEvent({ type: "presence", rooms: roomsNow, full: true });
      }, 0);
      return () => presenceListeners.delete(onEvent);
    },
    stage: (id, action, userId) =>
      mockWrite(() => {
        const a = access(id);
        if (a.kind !== "lounge") invalid("Only voice channels have a stage.");
        if (!a.canModerate) throw new ApiError("forbidden", "Only Admins, Superadmins and the project's lead run the stage.", 403);
        const s = roomOf(id).state;
        if (s.devices.length === 0) conflict("Nobody is in the call.");
        const me = meId();
        const mute = (uid: string) => {
          for (const d of s.devices) if (d.userId === uid) Object.assign(d, { muted: true, speaking: false });
        };
        if (action === "start" && !s.stage) {
          s.stage = true;
          s.speakerIds = [me];
          for (const uid of new Set(s.devices.map((d) => d.userId))) if (uid !== me) mute(uid);
        } else if (action === "end") {
          s.stage = false;
          s.speakerIds = [];
        } else if (action !== "start") {
          if (!userId || !s.devices.some((d) => d.userId === userId)) notFound("That person");
          s.hands = s.hands.filter((h) => h.userId !== userId);
          if (action === "invite" && s.stage && !s.speakerIds.includes(userId)) s.speakerIds = [...s.speakerIds, userId];
          if (action === "audience" && s.stage) {
            s.speakerIds = s.speakerIds.filter((x) => x !== userId);
            mute(userId);
          }
        }
        emit(id);
        return structuredClone(s);
      }),
  };
}
