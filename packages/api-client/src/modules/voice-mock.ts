import type { Person, VoiceDevice, VoiceLineEvent, VoicePerson, VoiceRoomEvent, VoiceRoomState, VoiceRoomSummary } from "@big-brain/types";
import { ApiError } from "../errors";
import { people, personRef, projectSeeds } from "../mock/fixtures";
import { conflict, hasLevel, mockList, mockRead, mockWrite, notFound, viewer } from "../mock/transport";
import { CHANNEL_SEEDS } from "./chat";
import type { VoiceApi } from "./voice";

/*
 * Mock voice: rooms in memory with demo people already inside, so the dock,
 * the room, the watching view and the fan work without Cloudflare or media.
 * The media side is faked in apps/web (mock transport). Demo:
 *  - #bangla-nlp-corpus: Tahmina live (Text and detail), Ayesha on camera, Nadia muted.
 *  - #scriptor: Farhan speaking, Imran.
 *  - Solutions lounge: Tanvir on his phone (try the two-device notice as Tanvir).
 */

interface MockRoom {
  state: VoiceRoomState;
  enabled: boolean;
}

const rooms = new Map<string, MockRoom>();
const roomListeners = new Map<string, Set<(event: VoiceRoomEvent) => void>>();
const lineListeners = new Set<(event: VoiceLineEvent) => void>();
const lounges = [
  { id: "lng_lab", name: "Lab lounge" },
  { id: "lng_solutions", name: "Solutions lounge" },
];
const enabledCompany = new Set(["ch_general", "ch_lab_general"]);
let doNotDisturb = false;
let speakTimer: ReturnType<typeof setInterval> | undefined;

/** Tests: forget every room. */
export function resetMockVoice(): void {
  rooms.clear();
  roomListeners.clear();
  doNotDisturb = false;
}

const vp = (id: string): VoicePerson => {
  const p = personRef(id);
  return { id: p.id, name: p.name, ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}) };
};

function device(userId: string, deviceId: string, extra: Partial<VoiceDevice> = {}): VoiceDevice {
  const kind = extra.kind ?? "laptop";
  return {
    deviceId,
    userId,
    kind,
    label: kind === "phone" ? "Phone" : kind === "tablet" ? "Tablet" : "Laptop",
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
  ch_bangla_nlp: [
    device("usr_tahmina", "demo-tahmina", { speaking: true, sharing: { mode: "detail", audio: false }, tracks: [{ name: "mic", kind: "mic" }, { name: "screen", kind: "screen" }] }),
    device("usr_ayesha", "demo-ayesha", { camera: true, tracks: [{ name: "mic", kind: "mic" }, { name: "camera", kind: "camera" }] }),
    device("usr_nadia", "demo-nadia", { muted: true }),
  ],
  ch_scriptor: [device("usr_farhan", "demo-farhan", { speaking: true }), device("usr_imran", "demo-imran")],
  lng_solutions: [device("usr_tanvir", "demo-tanvir-phone", { kind: "phone" })],
};

interface Access {
  name: string;
  kind: VoiceRoomState["kind"];
  conversationId: string | null;
  projectId: string | null;
  canUse: boolean;
  canManage: boolean;
  canModerate: boolean;
  defaultOn: boolean;
}

function access(roomId: string, who: Person = viewer()): Access {
  const lounge = lounges.find((l) => l.id === roomId);
  if (lounge) return { name: lounge.name, kind: "lounge", conversationId: null, projectId: null, canUse: true, canManage: hasLevel("admin", who), canModerate: hasLevel("admin", who), defaultOn: true };
  const ch = CHANNEL_SEEDS.find((c) => c.id === roomId);
  if (!ch) notFound("That voice room");
  const project = projectSeeds.find((p) => p.id === ch.projectId);
  const members: string[] = ch.memberIds ?? (project ? [...project.memberIds] : people.filter((p) => p.status === "active").map((p) => p.id));
  const readable = ch.kind === "dm" || ch.kind === "private" ? members.includes(who.id) : ch.kind === "project" ? members.includes(who.id) || hasLevel("admin", who) : true;
  if (!readable) throw new ApiError("forbidden", "You are not a member of this conversation.", 403);
  const name = ch.kind === "dm" ? members.filter((id) => id !== who.id).map((id) => personRef(id).name).join(", ") : ch.name;
  const isChannel = ch.kind !== "dm";
  return {
    name,
    kind: isChannel ? "channel" : "dm",
    conversationId: ch.id,
    projectId: ch.projectId,
    canUse: !ch.archived && (ch.postLevel === "member" || hasLevel("admin", who)),
    canManage: isChannel && hasLevel("admin", who),
    canModerate: isChannel && (hasLevel("admin", who) || project?.leadId === who.id),
    defaultOn: ch.kind === "project" || ch.kind === "dm" || enabledCompany.has(ch.id),
  };
}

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
      },
    };
    rooms.set(roomId, room);
  }
  room.state.name = a.name;
  return room;
}

function summary(roomId: string): VoiceRoomSummary {
  const a = access(roomId);
  const { state, enabled } = roomOf(roomId);
  return {
    roomId,
    kind: a.kind,
    name: a.name,
    enabled,
    mode: state.mode,
    conversationId: a.conversationId,
    canManage: a.canManage,
    canModerate: a.canModerate,
    people: enabled
      ? state.people.map((p) => {
          const mine = state.devices.filter((d) => d.userId === p.id);
          return { ...p, speaking: mine.some((d) => d.speaking), muted: mine.filter((d) => !d.soundElsewhere).every((d) => d.muted), camera: mine.some((d) => d.camera), sharing: mine.some((d) => !!d.sharing), devices: mine.length };
        })
      : [],
  };
}

function emit(roomId: string, event: VoiceRoomEvent = { type: "room", room: structuredClone(roomOf(roomId).state) }): void {
  for (const listener of roomListeners.get(roomId) ?? []) setTimeout(() => listener(structuredClone(event)), 0);
}

function syncPeople(state: VoiceRoomState): void {
  const ids = [...new Set(state.devices.map((d) => d.userId))];
  state.people = ids.map((id) => state.people.find((p) => p.id === id) ?? vp(id));
  if (state.devices.length === 0) state.startedAt = null;
  else state.startedAt ??= new Date().toISOString();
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
  const me = viewer().id;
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
    rooms: (ids) => mockList(() => ids.flatMap((id) => {
      try {
        return [summary(id)];
      } catch {
        return [];
      }
    }), () => []),
    lounges: () => mockList(() => lounges.map((l) => summary(l.id)), () => []),
    createLounge: (name) =>
      mockWrite(() => {
        if (!hasLevel("admin")) throw new ApiError("forbidden", "Only Admins and Superadmins create lounges.", 403);
        const id = `lng_${Math.random().toString(36).slice(2, 10)}`;
        lounges.push({ id, name });
        return summary(id);
      }),
    deleteLounge: (id) =>
      mockWrite(() => {
        const i = lounges.findIndex((l) => l.id === id);
        if (i < 0) notFound("That lounge");
        lounges.splice(i, 1);
        rooms.delete(id);
      }),
    room: (id) =>
      mockRead(() => {
        const a = access(id);
        const room = roomOf(id);
        return { summary: summary(id), room: room.state, joinProblem: !a.canUse ? "You cannot post here, so you cannot join its room." : room.enabled ? null : "The voice room in this channel is off. An Admin can switch it on." };
      }),
    updateRoom: (id, patch) =>
      mockWrite(() => {
        if (!access(id).canManage) throw new ApiError("forbidden", "Only Admins and Superadmins change voice room settings.", 403);
        const room = roomOf(id);
        if (patch.enabled !== undefined) room.enabled = patch.enabled;
        if (patch.mode) room.state.mode = patch.mode;
        if (patch.enabled === false) room.state.devices = [];
        syncPeople(room.state);
        emit(id);
        return summary(id);
      }),
    join: (id, input) =>
      mockWrite(() => {
        const a = access(id);
        const room = roomOf(id);
        if (!a.canUse) throw new ApiError("forbidden", "You cannot post here, so you cannot join its room.", 403);
        if (!room.enabled) conflict("The voice room in this channel is off. An Admin can switch it on.");
        const me = viewer().id;
        room.state.devices = room.state.devices.filter((d) => d.deviceId !== input.deviceId);
        const handedOff: string[] = [];
        for (const d of room.state.devices) {
          if (d.userId !== me || d.soundElsewhere) continue;
          d.soundElsewhere = true;
          d.speaking = false;
          handedOff.push(d.deviceId);
        }
        room.state.devices.push(device(me, input.deviceId, { kind: input.kind, muted: input.muted, status: input.status, tracks: [], joinedAt: new Date().toISOString() }));
        syncPeople(room.state);
        emit(id);
        return { room: room.state, deviceId: input.deviceId, sessionId: `mock-${input.deviceId}`, iceServers: [], socketToken: "mock", handedOff };
      }),
    leave: (id, deviceId, everywhere = false) =>
      mockWrite(() => {
        const room = roomOf(id);
        const me = viewer().id;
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
    moderate: (id, action, userId) =>
      mockWrite(() => {
        if (!access(id).canModerate) throw new ApiError("forbidden", "Only Admins, Superadmins and the project's lead moderate this room.", 403);
        const room = roomOf(id);
        const theirs = room.state.devices.filter((d) => d.userId === userId);
        if (theirs.length === 0) notFound("That person");
        if (action === "mute") for (const d of theirs) Object.assign(d, { muted: true, speaking: false });
        else room.state.devices = room.state.devices.filter((d) => d.userId !== userId);
        syncPeople(room.state);
        emit(id);
      }),
    call: (conversationId, video) =>
      mockWrite(() => {
        const room = roomOf(conversationId);
        if (room.state.kind !== "dm") throw new ApiError("invalid_input", "Calls ring only in direct messages. Join the channel's room instead.", 400);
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
            Object.assign(d, patch);
            if (patch.deafened) d.muted = true;
            if (d.muted) d.speaking = false;
          } else if (message.type === "take_sound") {
            for (const other of room.state.devices) if (other.userId === d.userId) other.soundElsewhere = other.deviceId !== deviceId;
          } else if (message.type === "sound") {
            emit(id, { type: "sound", deviceId, userId: d.userId, soundId: message.soundId });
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
  };
}
