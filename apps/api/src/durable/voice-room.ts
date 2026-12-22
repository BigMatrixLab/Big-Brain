import { DurableObject } from "cloudflare:workers";
import { createDb, schema } from "@big-brain/db";
import { eq, sql } from "drizzle-orm";
import type { GuestControls, GuestWaiting, VoiceChatMessage, VoiceModerationAction, VoiceRoomEvent, VoiceStageAction, VoiceRoomKind, VoiceRoomMode, VoiceRoomState, VoiceTrack } from "@big-brain/types";
import { LEFT_CLOSE_CODE } from "@big-brain/shared";
import { voiceClientMessage } from "@big-brain/validation";
import type { Env } from "../env";
import { presence } from "./voice-directory";
import {
  addChat,
  normalizeRoom,
  setHand,
  stageAction,
  callLine,
  huddleEndLine,
  huddleStartLine,
  canChat,
  deviceLabel,
  emptyRoom,
  expireRing,
  findDevice,
  isEmpty,
  join,
  leave,
  leaveEverywhere,
  markConnected,
  markDisconnected,
  setAway,
  muteForRoom,
  patchDevice,
  reset,
  resolveTracks,
  setSpeaking,
  setTracks,
  settleRing,
  startRing,
  stopShare,
  sweep,
  takeSound,
  type JoinInput,
  type RoomData,
} from "./voice-room-state";

/*
 * One Durable Object per voice room (decision 0016): who is in the room, on
 * which devices, muted, deafened, on camera, sharing or speaking. Live state
 * only, kept in this object's storage so it survives hibernation, and cleared
 * when the room empties. Media never passes through here; it goes browser to
 * Cloudflare Realtime SFU.
 *
 * The Worker checks the session and room access in D1, then calls the RPC
 * methods below with a verified person. Browsers open the room socket through
 * /ws/voice/rooms/:id (hibernating WebSockets, like chat's Conversation).
 */

export interface RoomMeta {
  roomId: string;
  kind: VoiceRoomKind;
  name: string;
  mode: VoiceRoomMode;
  conversationId: string | null;
  projectId: string | null;
  /** Guest meetings: when the room closes for everyone (Unix ms), and whether guests may chat. */
  endsAt?: number | null;
  guestChat?: boolean;
  hostId?: string;
}

interface SocketInfo {
  deviceId: string;
  userId: string;
}

/** The host's switches (guest meetings). Storage key "controls". */
interface Controls {
  coHosts: string[];
  locked: boolean;
  shareHostOnly: boolean;
  chatOff: boolean;
  guestMicsOff: boolean;
  guestCamsOff: boolean;
  spotlightId: string | null;
  blocked: string[];
}

const NO_CONTROLS: Controls = { coHosts: [], locked: false, shareHostOnly: false, chatOff: false, guestMicsOff: false, guestCamsOff: false, spotlightId: null, blocked: [] };

interface WaitRoom {
  waiting: GuestWaiting[];
  admitted: string[];
  denied: string[];
}

export type RoomResult<T> = { ok: true; value: T } | { ok: false; status: number; code: "not_found" | "forbidden" | "conflict"; message: string };

const SWEEP_MS = 10_000;
/** Speaking changes reach the presence sockets at most this often per room. */
const SPEAKING_PUSH_MS = 700;

function ok<T>(value: T): RoomResult<T> {
  return { ok: true, value };
}

const notInRoom: RoomResult<never> = { ok: false, status: 409, code: "conflict", message: "This device is not in the room any more. Join again." };

export class VoiceRoom extends DurableObject<Env> {
  private data: RoomData = emptyRoom();
  private meta: RoomMeta | null = null;
  /** Soundboard rate limit. In memory only: a hibernation resets it, which is harmless. */
  private readonly lastSound = new Map<string, number>();
  /** The last people list sent to the directory. */
  private lastPresence = "";
  /** Voice channels: this call's chat. Kept in storage (key "chat") and deleted when the call ends. */
  private chat: VoiceChatMessage[] = [];
  /** Guest meetings: guests waiting to be let in, and the ones already decided. Storage key "waitroom". */
  private controlsData: Controls = { ...NO_CONTROLS };
  private waitroom: WaitRoom = { waiting: [], admitted: [], denied: [] };
  /** The end time the room has already warned about (storage key "endwarn"). */
  private warnedFor = 0;
  /** Chat rate limit per device. In memory only, like the soundboard's. */
  private readonly lastChat = new Map<string, number>();
  /** A pending speaking push to the directory (at most one every SPEAKING_PUSH_MS). */
  private speakingTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.data = normalizeRoom(await ctx.storage.get<RoomData>("room"));
      this.meta = (await ctx.storage.get<RoomMeta>("meta")) ?? null;
      this.chat = (await ctx.storage.get<VoiceChatMessage[]>("chat")) ?? [];
      this.waitroom = (await ctx.storage.get<WaitRoom>("waitroom")) ?? { waiting: [], admitted: [], denied: [] };
      this.controlsData = { ...NO_CONTROLS, ...((await ctx.storage.get<Controls>("controls")) ?? {}) };
      this.warnedFor = (await ctx.storage.get<number>("endwarn")) ?? 0;
    });
    // Browsers ping every 15 seconds; the runtime answers without waking the object.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  // ---------- RPC from the Worker ----------

  async admit(meta: RoomMeta, input: JoinInput): Promise<{ room: VoiceRoomState; handedOff: string[] }> {
    await this.setMeta(meta);
    const starting = isEmpty(this.data);
    const { handedOff } = join(this.data, input, Date.now());
    await this.commit();
    // The first person into a channel's room starts a huddle: one line in the channel, once.
    if (starting && meta.kind === "channel" && meta.conversationId) await this.postCallLine(meta.conversationId, input.person.id, huddleStartLine(input.person.name));
    return { room: this.state(), handedOff };
  }

  async snapshot(meta: RoomMeta): Promise<VoiceRoomState> {
    this.meta = meta;
    return this.state();
  }

  async leave(userId: string, deviceId: string, everywhere: boolean): Promise<RoomResult<VoiceRoomState>> {
    const device = findDevice(this.data, deviceId);
    if (device && device.userId !== userId) return { ok: false, status: 403, code: "forbidden", message: "That device is not yours." };
    const removed = everywhere ? leaveEverywhere(this.data, userId) : leave(this.data, deviceId);
    this.closeSockets(removed, "left");
    await this.commit(userId);
    return ok(this.state());
  }

  /** Checks a device belongs to the person and holds this Realtime session. */
  async checkDevice(userId: string, deviceId: string, sessionId: string): Promise<RoomResult<true>> {
    const d = findDevice(this.data, deviceId);
    if (!d || d.userId !== userId || d.sessionId !== sessionId) return notInRoom;
    return ok(true);
  }

  async publish(userId: string, deviceId: string, sessionId: string, tracks: VoiceTrack[]): Promise<RoomResult<true>> {
    const check = await this.checkDevice(userId, deviceId, sessionId);
    if (!check.ok) return check;
    setTracks(this.data, deviceId, tracks, []);
    await this.commit();
    return ok(true);
  }

  async unpublish(userId: string, deviceId: string, sessionId: string, names: string[]): Promise<RoomResult<true>> {
    const check = await this.checkDevice(userId, deviceId, sessionId);
    if (!check.ok) return check;
    if (names.length > 0) {
      setTracks(this.data, deviceId, [], names);
      await this.commit();
    }
    return ok(true);
  }

  /** The Realtime sessions behind the tracks a device wants. Tracks outside this room come back with no session. */
  async resolve(userId: string, deviceId: string, sessionId: string, wanted: { deviceId: string; name: string }[]): Promise<RoomResult<{ deviceId: string; name: string; sessionId: string | null }[]>> {
    const check = await this.checkDevice(userId, deviceId, sessionId);
    if (!check.ok) return check;
    return ok(resolveTracks(this.data, wanted));
  }

  /** Moderation. The Worker has checked the actor may moderate and writes the audit line. */
  async moderate(action: VoiceModerationAction, targetUserId: string, byName: string, toRoomId?: string): Promise<RoomResult<number>> {
    const devices = this.data.devices.filter((d) => d.userId === targetUserId).map((d) => d.deviceId);
    if (devices.length === 0) return { ok: false, status: 404, code: "not_found", message: "That person is not in the room any more." };
    const sharing = this.data.devices.filter((d) => d.userId === targetUserId && d.sharing).map((d) => d.deviceId);
    if (action === "stop_share" && sharing.length === 0) return { ok: false, status: 409, code: "conflict", message: "They are not sharing their screen." };
    const event: VoiceRoomEvent = { type: "moderated", action, byName, ...(toRoomId ? { toRoomId } : {}) };
    // Stopping a share only concerns the devices that share; the browser there ends its capture.
    this.send(action === "stop_share" ? sharing : devices, event);
    if (action === "mute") muteForRoom(this.data, targetUserId);
    else if (action === "stop_share") stopShare(this.data, targetUserId);
    else {
      leaveEverywhere(this.data, targetUserId);
      this.closeSockets(devices, "left");
    }
    await this.commit();
    return ok(action === "stop_share" ? sharing.length : devices.length);
  }

  /** A moderator's stage action (the Worker checked they may moderate). Voice channels only. */
  async stage(action: VoiceStageAction, actorId: string, userId?: string): Promise<RoomResult<VoiceRoomState>> {
    if (this.meta?.kind !== "lounge") return { ok: false, status: 409, code: "conflict", message: "Only voice channels have a stage." };
    if (isEmpty(this.data)) return { ok: false, status: 409, code: "conflict", message: "Nobody is in the call." };
    if (userId && !this.data.devices.some((d) => d.userId === userId)) return { ok: false, status: 404, code: "not_found", message: "That person is not in the room any more." };
    if (stageAction(this.data, action, actorId, userId)) await this.commit();
    return ok(this.state());
  }

  // ---------- Guest meetings: the waiting room ----------

  /** A guest asks to come in (approval meetings). Idempotent: a reload keeps their place. */
  async wait(meta: RoomMeta, guestId: string, name: string): Promise<"waiting" | "admitted" | "denied"> {
    await this.setMeta(meta);
    if (this.controlsData.blocked.includes(guestId)) return "denied";
    if (this.waitroom.admitted.includes(guestId)) return "admitted";
    if (this.waitroom.denied.includes(guestId)) return "denied";
    if (!this.waitroom.waiting.some((w) => w.guestId === guestId)) {
      this.waitroom.waiting.push({ guestId, name, at: new Date().toISOString() });
      await this.saveWaitroom();
    }
    return "waiting";
  }

  async waitStatus(guestId: string): Promise<"waiting" | "admitted" | "denied" | "unknown"> {
    if (this.controlsData.blocked.includes(guestId)) return "denied";
    if (this.waitroom.admitted.includes(guestId)) return "admitted";
    if (this.waitroom.denied.includes(guestId)) return "denied";
    return this.waitroom.waiting.some((w) => w.guestId === guestId) ? "waiting" : "unknown";
  }

  async waiting(): Promise<GuestWaiting[]> {
    return this.waitroom.waiting;
  }

  /** The host's decision on one waiting guest. */
  async decide(guestId: string, decision: "admit" | "deny"): Promise<RoomResult<GuestWaiting[]>> {
    const entry = this.waitroom.waiting.find((w) => w.guestId === guestId);
    if (!entry) return { ok: false, status: 404, code: "not_found", message: "That guest is not waiting any more." };
    this.waitroom.waiting = this.waitroom.waiting.filter((w) => w.guestId !== guestId);
    (decision === "admit" ? this.waitroom.admitted : this.waitroom.denied).push(guestId);
    await this.saveWaitroom();
    return ok(this.waitroom.waiting);
  }

  // ---------- Guest meetings: host controls ----------

  /** The host or a co-host: the people the switches never limit. */
  private privileged(userId: string): boolean {
    return userId === this.meta?.hostId || this.controlsData.coHosts.includes(userId);
  }

  async isCoHost(userId: string): Promise<boolean> {
    return this.controlsData.coHosts.includes(userId);
  }

  async blockedIds(): Promise<string[]> {
    return this.controlsData.blocked;
  }

  async lockedNow(): Promise<boolean> {
    return this.controlsData.locked;
  }

  private async saveControls(): Promise<void> {
    await this.ctx.storage.put("controls", this.controlsData);
    await this.commit();
  }

  /** Mute everyone but the person asking. They can unmute themselves again. */
  async muteAll(exceptId: string, byName: string): Promise<number> {
    const targets = [...new Set(this.data.devices.filter((d) => d.userId !== exceptId && !d.muted).map((d) => d.userId))];
    for (const id of targets) {
      this.send(this.data.devices.filter((d) => d.userId === id).map((d) => d.deviceId), { type: "moderated", action: "mute", byName });
      muteForRoom(this.data, id);
    }
    if (targets.length > 0) await this.commit();
    return targets.length;
  }

  async setLocked(on: boolean): Promise<void> {
    this.controlsData.locked = on;
    await this.saveControls();
  }

  /** "share", "chat", "guestMics" or "guestCams" on or off. Turning guest microphones off mutes the guests now. */
  async setSwitch(name: "share" | "chat" | "guestMics" | "guestCams", allowed: boolean, byName: string): Promise<void> {
    if (name === "share") this.controlsData.shareHostOnly = !allowed;
    else if (name === "chat") this.controlsData.chatOff = !allowed;
    else if (name === "guestMics") this.controlsData.guestMicsOff = !allowed;
    else this.controlsData.guestCamsOff = !allowed;
    if (name === "guestMics" && !allowed) {
      for (const id of new Set(this.data.devices.filter((d) => d.userId.startsWith("gst_") && !d.muted).map((d) => d.userId))) {
        this.send(this.data.devices.filter((d) => d.userId === id).map((d) => d.deviceId), { type: "moderated", action: "mute", byName });
        muteForRoom(this.data, id);
      }
    }
    await this.saveControls();
  }

  async spotlight(userId: string | null): Promise<RoomResult<true>> {
    if (userId && !this.data.devices.some((d) => d.userId === userId)) return { ok: false, status: 404, code: "not_found", message: "That person is not in the room any more." };
    this.controlsData.spotlightId = userId;
    await this.saveControls();
    return ok(true);
  }

  async setCoHost(userId: string, on: boolean): Promise<RoomResult<true>> {
    if (userId === this.meta?.hostId) return { ok: false, status: 409, code: "conflict", message: "The host already has every control." };
    if (on && !this.data.devices.some((d) => d.userId === userId)) return { ok: false, status: 404, code: "not_found", message: "That person is not in the room any more." };
    const rest = this.controlsData.coHosts.filter((id) => id !== userId);
    this.controlsData.coHosts = on ? [...rest, userId] : rest;
    await this.saveControls();
    return ok(true);
  }

  /** Removes a guest and keeps them out: their token no longer joins or waits. */
  async block(userId: string, byName: string): Promise<RoomResult<true>> {
    if (userId === this.meta?.hostId) return { ok: false, status: 403, code: "forbidden", message: "The host cannot be blocked." };
    const devices = this.data.devices.filter((d) => d.userId === userId).map((d) => d.deviceId);
    const waiting = this.waitroom.waiting.some((w) => w.guestId === userId);
    if (devices.length === 0 && !waiting) return { ok: false, status: 404, code: "not_found", message: "That person is not here any more." };
    if (!this.controlsData.blocked.includes(userId)) this.controlsData.blocked.push(userId);
    this.controlsData.coHosts = this.controlsData.coHosts.filter((id) => id !== userId);
    if (this.controlsData.spotlightId === userId) this.controlsData.spotlightId = null;
    if (waiting) {
      this.waitroom.waiting = this.waitroom.waiting.filter((w) => w.guestId !== userId);
      this.waitroom.denied.push(userId);
      await this.saveWaitroom();
    }
    if (devices.length > 0) {
      this.send(devices, { type: "moderated", action: "disconnect", byName });
      leaveEverywhere(this.data, userId);
      this.closeSockets(devices, "removed");
    }
    await this.saveControls();
    return ok(true);
  }

  async admitAll(): Promise<GuestWaiting[]> {
    this.waitroom.admitted.push(...this.waitroom.waiting.map((w) => w.guestId));
    this.waitroom.waiting = [];
    await this.saveWaitroom();
    return this.waitroom.waiting;
  }

  /** Drops the parts of a device's own state change that the host's switches forbid. */
  private allowedPatch<T extends { muted?: boolean; camera?: boolean; sharing?: unknown }>(userId: string, patch: T): T {
    if (this.meta?.kind !== "guest" || this.privileged(userId)) return patch;
    const next = { ...patch };
    const guest = userId.startsWith("gst_");
    if (guest && this.controlsData.guestMicsOff && next.muted === false) delete next.muted;
    if (guest && this.controlsData.guestCamsOff && next.camera === true) delete next.camera;
    if (this.controlsData.shareHostOnly && next.sharing) delete next.sharing;
    return next;
  }

  async shareBlocked(userId: string, names: string[]): Promise<string | null> {
    if (this.meta?.kind !== "guest" || this.privileged(userId)) return null;
    if (this.controlsData.shareHostOnly && names.some((n) => n === "screen" || n === "screen_audio")) return "The host turned screen sharing off for everyone else.";
    if (userId.startsWith("gst_") && this.controlsData.guestCamsOff && names.includes("camera")) return "The host turned guest cameras off.";
    return null;
  }

  private async saveWaitroom(): Promise<void> {
    await this.ctx.storage.put("waitroom", this.waitroom);
  }

  /** The room was switched off: everyone leaves. */
  async shutDown(reason: "disabled" | "ended" = "disabled"): Promise<number> {
    const devices = this.data.devices.map((d) => d.deviceId);
    this.closeSockets(devices, reason);
    if (reason === "ended") await this.clearWaitroom();
    this.data.devices = [];
    this.data.people = {};
    await this.commit();
    return devices.length;
  }

  async ring(meta: RoomMeta, callerId: string, calleeIds: string[], video: boolean): Promise<VoiceRoomState> {
    await this.setMeta(meta);
    startRing(this.data, callerId, calleeIds, video, Date.now());
    await this.commit();
    return this.state();
  }

  async settle(userId: string, answer: "answered" | "declined"): Promise<RoomResult<VoiceRoomState>> {
    if (!settleRing(this.data, userId, answer)) return { ok: false, status: 409, code: "conflict", message: "This call is no longer ringing." };
    await this.commit();
    return ok(this.state());
  }

  async cancelRing(callerId: string): Promise<RoomResult<string[]>> {
    const ring = this.data.ring;
    if (!ring) return ok([]);
    if (ring.callerId !== callerId) return { ok: false, status: 403, code: "forbidden", message: "Only the person calling can cancel the call." };
    this.data.ring = null;
    await this.commit();
    return ok(ring.pendingIds);
  }

  // ---------- State ----------

  private async setMeta(meta: RoomMeta): Promise<void> {
    this.meta = meta;
    await this.ctx.storage.put("meta", meta);
  }

  private state(): VoiceRoomState {
    const meta = this.meta ?? { roomId: "", kind: "channel" as const, name: "", mode: "voice" as const, conversationId: null, projectId: null };
    return {
      ...meta,
      startedAt: this.data.startedAt === null ? null : new Date(this.data.startedAt).toISOString(),
      people: Object.values(this.data.people),
      devices: this.data.devices.map((d) => ({
        deviceId: d.deviceId,
        userId: d.userId,
        kind: d.kind,
        label: deviceLabel(d.kind),
        muted: d.muted,
        deafened: d.deafened,
        soundElsewhere: d.soundElsewhere,
        camera: d.camera,
        sharing: d.sharing,
        speaking: d.speaking,
        status: d.status,
        connected: d.disconnectedAt === null,
        tracks: d.tracks,
        joinedAt: new Date(d.joinedAt).toISOString(),
      })),
      ...(this.meta?.kind === "guest" && this.meta.hostId
        ? ({
            guest: {
              hostId: this.meta.hostId,
              coHosts: this.controlsData.coHosts,
              locked: this.controlsData.locked,
              shareHostOnly: this.controlsData.shareHostOnly,
              chatOff: this.controlsData.chatOff,
              guestMicsOff: this.controlsData.guestMicsOff,
              guestCamsOff: this.controlsData.guestCamsOff,
              spotlightId: this.controlsData.spotlightId,
            } satisfies GuestControls,
          })
        : {}),
      ring: this.data.ring,
      stage: this.data.stage,
      speakerIds: this.data.speakers,
      hands: this.data.hands.map((h) => ({ userId: h.userId, at: new Date(h.at).toISOString() })),
    };
  }

  /** Saves, tells every socket, keeps the sweep alarm running, and ends the call when the room empties. */
  private async commit(lastUserId?: string): Promise<void> {
    if (isEmpty(this.data) && this.data.startedAt !== null) {
      const { lengthMs, peak } = reset(this.data, Date.now());
      // The call ended: its chat goes with it.
      await this.clearChat();
      // A project lead's invites last as long as the meeting.
      if (this.meta?.kind === "channel") await this.clearInvites();
      if (this.meta?.kind === "guest") await this.recordUsage(lengthMs, peak);
      if (this.meta?.kind === "dm" && peak >= 2 && this.meta.conversationId && lastUserId) await this.postCallLine(this.meta.conversationId, lastUserId, callLine(lengthMs));
      // A huddle in a channel: say how long it lasted (not when someone was alone in it).
      if (this.meta?.kind === "channel" && peak >= 2 && this.meta.conversationId && lastUserId) await this.postCallLine(this.meta.conversationId, lastUserId, huddleEndLine(lengthMs));
    }
    await this.ctx.storage.put("room", this.data);
    const state = this.state();
    this.broadcast({ type: "room", room: state });
    await this.publishPresence(state);
    if ((!isEmpty(this.data) || this.data.ring) && (await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + SWEEP_MS);
  }

  /** Adds this meeting to the month's totals. Never fails the leave. */
  private async clearInvites(): Promise<void> {
    if (!this.meta) return;
    try {
      await createDb(this.env.DB).delete(schema.voiceRoomPeople).where(eq(schema.voiceRoomPeople.roomId, this.meta.roomId));
    } catch {
      // The invite is harmless once the meeting ends: it only opens this room, and the next meeting clears it.
    }
  }

  private async recordUsage(lengthMs: number, peak: number): Promise<void> {
    try {
      const month = new Date(Date.now() + 6 * 3_600_000).toISOString().slice(0, 7);
      const minutes = Math.round(lengthMs / 60_000);
      const db = createDb(this.env.DB);
      await db
        .insert(schema.guestUsage)
        .values({ month, meetings: 1, minutes, personMinutes: minutes * peak })
        .onConflictDoUpdate({
          target: schema.guestUsage.month,
          set: { meetings: sql`${schema.guestUsage.meetings} + 1`, minutes: sql`${schema.guestUsage.minutes} + ${minutes}`, personMinutes: sql`${schema.guestUsage.personMinutes} + ${minutes * peak}` },
        });
    } catch (e) {
      console.error("Guest usage failed", e instanceof Error ? e.message : "unknown");
    }
  }

  private async clearChat(): Promise<void> {
    this.lastChat.clear();
    if (this.chat.length === 0) return;
    this.chat = [];
    await this.ctx.storage.delete("chat");
  }

  /** Only voice channels have a chat; a DM call has its own conversation. */
  private get hasChat(): boolean {
    return this.meta?.kind === "lounge" || (this.meta?.kind === "guest" && this.meta.guestChat !== false);
  }

  /** Tells the presence sockets who is speaking, once the burst settles (trailing, so the last state always goes out). */
  private queueSpeakingPush(): void {
    if (this.speakingTimer) return;
    this.speakingTimer = setTimeout(() => {
      this.speakingTimer = null;
      const roomId = this.meta?.roomId;
      if (!roomId) return;
      void this.env.VOICE_DIRECTORY.get(this.env.VOICE_DIRECTORY.idFromName("main"))
        .speaking(roomId, presence(this.state()))
        .catch(() => undefined);
    }, SPEAKING_PUSH_MS);
  }

  /** Tells the voice directory who is here, when that changed (speaking is left out: it changes too often). */
  private async publishPresence(state: VoiceRoomState): Promise<void> {
    const roomId = this.meta?.roomId;
    if (!roomId) return;
    const people = presence(state).map((p) => ({ ...p, speaking: false }));
    const sig = JSON.stringify(people);
    if (sig === this.lastPresence) return;
    try {
      await this.env.VOICE_DIRECTORY.get(this.env.VOICE_DIRECTORY.idFromName("main")).update(roomId, people);
      this.lastPresence = sig;
    } catch (e) {
      console.error("Voice directory update failed", e instanceof Error ? e.message : "unknown");
    }
  }

  /** "Call, 12 minutes" in the DM. Never fails the leave. */
  private async postCallLine(conversationId: string, viewerId: string, text: string): Promise<void> {
    try {
      const stub = this.env.CONVERSATIONS.get(this.env.CONVERSATIONS.idFromName(conversationId));
      const body = { op: "system", event: "call", text, conversationId, viewerId, origin: this.env.APP_URL, demo: this.env.SEED_DEMO === "1" };
      await stub.fetch("https://conversation/rpc", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    } catch (e) {
      console.error("Call line failed", e instanceof Error ? e.message : "unknown");
    }
  }

  override async alarm(): Promise<void> {
    const now = Date.now();
    const lastPing = new Map<string, number>();
    for (const { ws, info } of this.sockets()) {
      const at = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime();
      if (at !== undefined) lastPing.set(info.deviceId, Math.max(lastPing.get(info.deviceId) ?? 0, at));
    }
    if (await this.checkEnd(now)) return;
    const before = this.data.devices.length;
    const lastUser = this.data.devices[0]?.userId;
    const removed = sweep(this.data, now, lastPing);
    // Not "left": the device did not leave, and joins again if it is still there (a phone back from the background).
    this.closeSockets(removed, "timeout");
    const missed = expireRing(this.data, now);
    const roomId = this.meta?.roomId;
    if (roomId && missed.length > 0) {
      await Promise.all(
        missed.map((id) =>
          this.env.VOICE_LINES.get(this.env.VOICE_LINES.idFromName(id))
            .deliver({ type: "ring_ended", roomId, reason: "missed" })
            .catch(() => 0),
        ),
      );
    }
    if (removed.length > 0 || missed.length > 0 || before !== this.data.devices.length) await this.commit(lastUser);
    if (!isEmpty(this.data) || this.data.ring) await this.ctx.storage.setAlarm(Date.now() + SWEEP_MS);
  }

  // ---------- Sockets ----------

  private sockets(): { ws: WebSocket; info: SocketInfo }[] {
    return this.ctx.getWebSockets().flatMap((ws) => {
      const info = ws.deserializeAttachment() as SocketInfo | null;
      return info ? [{ ws, info }] : [];
    });
  }

  private broadcast(event: VoiceRoomEvent): void {
    const text = JSON.stringify(event);
    for (const { ws } of this.sockets()) {
      try {
        ws.send(text);
      } catch {
        // Closing socket; the browser reconnects.
      }
    }
  }

  private send(deviceIds: string[], event: VoiceRoomEvent): void {
    const text = JSON.stringify(event);
    for (const { ws, info } of this.sockets()) {
      if (!deviceIds.includes(info.deviceId)) continue;
      try {
        ws.send(text);
      } catch {
        // Closing socket.
      }
    }
  }

  private async clearWaitroom(): Promise<void> {
    this.waitroom = { waiting: [], admitted: [], denied: [] };
    this.controlsData = { ...NO_CONTROLS };
    await this.ctx.storage.delete(["waitroom", "endwarn", "controls"]);
    this.warnedFor = 0;
  }

  /** Guest meetings: warn five minutes before the end time, then close the room for everyone. */
  private async checkEnd(now: number): Promise<boolean> {
    const endsAt = this.meta?.kind === "guest" ? (this.meta.endsAt ?? null) : null;
    if (endsAt === null) return false;
    if (now >= endsAt) {
      await this.shutDown("ended");
      return true;
    }
    if (now >= endsAt - 5 * 60 * 1000 && this.warnedFor !== endsAt) {
      this.warnedFor = endsAt;
      await this.ctx.storage.put("endwarn", endsAt);
      this.broadcast({ type: "ending", at: new Date(endsAt).toISOString() });
    }
    return false;
  }

  private closeSockets(deviceIds: string[], reason: "left" | "disabled" | "ended" | "removed" | "timeout"): void {
    if (deviceIds.length === 0) return;
    this.send(deviceIds, { type: "closed", reason });
    for (const { ws, info } of this.sockets()) {
      if (!deviceIds.includes(info.deviceId)) continue;
      try {
        ws.close(4000, reason);
      } catch {
        // Already closed.
      }
    }
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const deviceId = request.headers.get("x-device-id");
    const userId = request.headers.get("x-user-id");
    const device = deviceId ? findDevice(this.data, deviceId) : undefined;
    if (!deviceId || !userId || !device || device.userId !== userId) return new Response("Join the room first", { status: 409 });
    // A second socket for the same device (a reconnect) replaces the first.
    for (const { ws, info } of this.sockets()) {
      if (info.deviceId !== deviceId) continue;
      try {
        ws.close(4001, "replaced");
      } catch {
        // Already closed.
      }
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ deviceId, userId } satisfies SocketInfo);
    markConnected(this.data, deviceId);
    await this.ctx.storage.put("room", this.data);
    server.send(JSON.stringify({ type: "room", room: this.state() } satisfies VoiceRoomEvent));
    if (this.hasChat) server.send(JSON.stringify({ type: "chat_history", messages: this.chat } satisfies VoiceRoomEvent));
    this.broadcast({ type: "room", room: this.state() });
    if ((await this.ctx.storage.getAlarm()) === null) await this.ctx.storage.setAlarm(Date.now() + SWEEP_MS);
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    // A chat message of 500 characters can take up to 6 times that once escaped as JSON.
    if (typeof message !== "string" || message.length > 4000) return;
    const me = ws.deserializeAttachment() as SocketInfo | null;
    if (!me) return;
    let raw: unknown;
    try {
      raw = JSON.parse(message);
    } catch {
      return;
    }
    const parsed = voiceClientMessage.safeParse(raw);
    if (!parsed.success) return;
    const msg = parsed.data;
    const now = Date.now();
    switch (msg.type) {
      case "speaking":
        if (setSpeaking(this.data, me.deviceId, msg.speaking, now)) {
          await this.ctx.storage.put("room", this.data);
          this.broadcast({ type: "speaking", deviceId: me.deviceId, speaking: msg.speaking });
          this.queueSpeakingPush();
        }
        return;
      case "state": {
        const { type: _type, ...asked } = msg;
        const patch = this.allowedPatch(me.userId, asked);
        if (patchDevice(this.data, me.deviceId, patch)) await this.commit();
        // Refused (an unmute from the audience): tell the device, so it goes back to muted.
        else if (asked.muted === false || asked.camera === true || asked.sharing) ws.send(JSON.stringify({ type: "room", room: this.state() } satisfies VoiceRoomEvent));
        return;
      }
      case "away":
        if (setAway(this.data, me.deviceId, msg.away, now)) await this.ctx.storage.put("room", this.data);
        return;
      case "hand":
        if (setHand(this.data, me.userId, msg.raised, now)) await this.commit();
        return;
      case "take_sound":
        if (takeSound(this.data, me.deviceId)) await this.commit();
        return;
      case "sound": {
        const d = findDevice(this.data, me.deviceId);
        // At most one sound per device every 3 seconds.
        if (!d || d.soundElsewhere || now - (this.lastSound.get(me.deviceId) ?? 0) < 3000) return;
        this.lastSound.set(me.deviceId, now);
        this.broadcast({ type: "sound", deviceId: me.deviceId, userId: me.userId, soundId: msg.soundId });
        return;
      }
      case "chat": {
        if (!this.hasChat || (this.controlsData.chatOff && !this.privileged(me.userId)) || !canChat(this.data, me.deviceId, me.userId, now, this.lastChat.get(me.deviceId))) return;
        this.lastChat.set(me.deviceId, now);
        const person = this.data.people[me.userId];
        const message: VoiceChatMessage = {
          id: `${now.toString(36)}-${crypto.randomUUID().slice(0, 8)}`,
          userId: me.userId,
          name: person?.name ?? "Someone",
          ...(person?.avatarUrl ? { avatarUrl: person.avatarUrl } : {}),
          text: msg.text,
          at: new Date(now).toISOString(),
        };
        this.chat = addChat(this.chat, message);
        await this.ctx.storage.put("chat", this.chat);
        this.broadcast({ type: "chat", message });
        return;
      }
    }
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    const me = ws.deserializeAttachment() as SocketInfo | null;
    if (me && code === LEFT_CLOSE_CODE) {
      // The person pressed Leave: gone at once, no reconnect grace, everyone's list updates now.
      if (leave(this.data, me.deviceId).length > 0) await this.commit(me.userId);
    }
    // 4001: replaced by a newer socket for the same device; it is still here.
    else if (me && code !== 4001 && markDisconnected(this.data, me.deviceId, Date.now())) await this.commit();
    try {
      ws.close(code === 1005 || code === 1006 || code < 1000 ? 1000 : code);
    } catch {
      // Already closed.
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws, 1011);
  }
}
