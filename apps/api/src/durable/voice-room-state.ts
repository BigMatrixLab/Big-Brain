import type { VoiceChatMessage, VoiceDeviceKind, VoicePerson, VoiceRing, VoiceShareMode, VoiceStatus, VoiceTrack, VoiceTrackKind } from "@big-brain/types";

/*
 * The VoiceRoom Durable Object's live state, as plain data and pure functions so
 * it can be tested without sockets (apps/api/test/voice-room-state.test.ts).
 * Nothing here is ever written to D1: when the room empties, it is gone.
 */

/** A device whose socket closed is kept this long, so a reconnect keeps its place. */
export const RECONNECT_GRACE_MS = 30_000;
/** A phone whose page went to the background says so; it keeps its place this long without a heartbeat. */
export const AWAY_GRACE_MS = 10 * 60_000;
/** A device must open its socket this soon after joining. */
export const CONNECT_GRACE_MS = 30_000;
/** Speaking changes are accepted at most 4 times a second per device. */
export const SPEAKING_MIN_GAP_MS = 250;
/** A DM call rings for 30 seconds. */
export const RING_MS = 30_000;

export interface DeviceRecord {
  deviceId: string;
  userId: string;
  kind: VoiceDeviceKind;
  muted: boolean;
  deafened: boolean;
  soundElsewhere: boolean;
  camera: boolean;
  sharing: { mode: VoiceShareMode; audio: boolean } | null;
  speaking: boolean;
  status: VoiceStatus;
  /** The device's Realtime SFU session. Track calls must name it. */
  sessionId: string;
  tracks: VoiceTrack[];
  joinedAt: number;
  /** When the socket last closed; null while it is open (or never opened yet). */
  disconnectedAt: number | null;
  /** Set when the socket first opens. */
  connectedOnce: boolean;
  /** When the device said its page went to the background (a phone); null while it is in front. Missing in older records. */
  awayAt?: number | null;
  lastSpeakingAt: number;
}

export interface RoomData {
  devices: DeviceRecord[];
  people: Record<string, VoicePerson>;
  ring: VoiceRing | null;
  startedAt: number | null;
  /** Most people in the room at once since it started (for the DM "Call, 12 minutes" line). */
  peak: number;
  /** Stage: only speakers may unmute. Ends with the call. */
  stage: boolean;
  speakers: string[];
  /** Raised hands, oldest first. */
  hands: { userId: string; at: number }[];
}

export function emptyRoom(): RoomData {
  return { devices: [], people: {}, ring: null, startedAt: null, peak: 0, stage: false, speakers: [], hands: [] };
}

/** Rooms stored before the stage existed get its fields. */
export function normalizeRoom(stored: Partial<RoomData> | undefined): RoomData {
  return { ...emptyRoom(), ...(stored ?? {}) };
}

export interface JoinInput {
  person: VoicePerson;
  deviceId: string;
  kind: VoiceDeviceKind;
  sessionId: string;
  muted: boolean;
  status: VoiceStatus;
}

export interface JoinResult {
  /** Other devices of the same person whose microphone and sound moved to this one. */
  handedOff: string[];
}

const DEVICE_LABEL: Record<VoiceDeviceKind, string> = { laptop: "Laptop", desktop: "Desktop", phone: "Phone", tablet: "Tablet" };

export function deviceLabel(kind: VoiceDeviceKind): string {
  return DEVICE_LABEL[kind];
}

function peopleCount(data: RoomData): number {
  return new Set(data.devices.map((d) => d.userId)).size;
}

/**
 * Admits a device. The two-device rule: the person's other devices stay in the
 * room but their microphone and sound go off (soundElsewhere), unless they were
 * muted already. Joining again with the same device id replaces it (a reload or a reconnect) and keeps where the
 * sound is.
 */
export function join(data: RoomData, input: JoinInput, now: number): JoinResult {
  // A device still in the room joining again is a reconnect (a network blip, a phone back from the background), not
  // a new device: it keeps where the sound is. Before, a laptop reconnecting took the sound from the phone in use.
  const before = data.devices.find((d) => d.deviceId === input.deviceId && d.userId === input.person.id);
  data.devices = data.devices.filter((d) => d.deviceId !== input.deviceId);
  const handedOff: string[] = [];
  for (const other of data.devices) {
    if (before || other.userId !== input.person.id || other.soundElsewhere) continue;
    other.soundElsewhere = true;
    other.speaking = false;
    handedOff.push(other.deviceId);
  }
  data.devices.push({
    deviceId: input.deviceId,
    userId: input.person.id,
    kind: input.kind,
    // On a stage, the audience joins muted.
    muted: input.muted || !canTalk(data, input.person.id),
    deafened: false,
    soundElsewhere: before?.soundElsewhere ?? false,
    camera: false,
    sharing: null,
    speaking: false,
    status: input.status,
    sessionId: input.sessionId,
    tracks: [],
    joinedAt: now,
    disconnectedAt: null,
    connectedOnce: false,
    lastSpeakingAt: 0,
  });
  data.people[input.person.id] = input.person;
  if (data.startedAt === null) data.startedAt = now;
  data.peak = Math.max(data.peak, peopleCount(data));
  return { handedOff };
}

export function findDevice(data: RoomData, deviceId: string): DeviceRecord | undefined {
  return data.devices.find((d) => d.deviceId === deviceId);
}

/** Removes devices and forgets people with none left. Returns the removed device ids. */
function removeWhere(data: RoomData, test: (d: DeviceRecord) => boolean): string[] {
  const removed = data.devices.filter(test).map((d) => d.deviceId);
  if (removed.length === 0) return removed;
  data.devices = data.devices.filter((d) => !test(d));
  const present = new Set(data.devices.map((d) => d.userId));
  for (const id of Object.keys(data.people)) if (!present.has(id)) delete data.people[id];
  // Someone who left has no hand up and no place on the stage.
  data.hands = data.hands.filter((h) => present.has(h.userId));
  data.speakers = data.speakers.filter((id) => present.has(id));
  // If the device that had the sound left, give it back to the person's newest other device.
  for (const userId of present) {
    const mine = data.devices.filter((d) => d.userId === userId);
    if (mine.length > 0 && mine.every((d) => d.soundElsewhere)) {
      const newest = mine.reduce((a, b) => (b.joinedAt > a.joinedAt ? b : a));
      newest.soundElsewhere = false;
    }
  }
  return removed;
}

export function leave(data: RoomData, deviceId: string): string[] {
  return removeWhere(data, (d) => d.deviceId === deviceId);
}

export function leaveEverywhere(data: RoomData, userId: string): string[] {
  return removeWhere(data, (d) => d.userId === userId);
}

export function isEmpty(data: RoomData): boolean {
  return data.devices.length === 0;
}

/** Clears what only matters while the room is live. Returns the call's length in ms and its peak. */
export function reset(data: RoomData, now: number): { lengthMs: number; peak: number } {
  const out = { lengthMs: data.startedAt === null ? 0 : now - data.startedAt, peak: data.peak };
  data.devices = [];
  data.people = {};
  data.startedAt = null;
  data.peak = 0;
  data.stage = false;
  data.speakers = [];
  data.hands = [];
  return out;
}

export interface StatePatch {
  muted?: boolean;
  deafened?: boolean;
  camera?: boolean;
  sharing?: { mode: VoiceShareMode; audio: boolean } | null;
  status?: VoiceStatus;
}

/** A device changes its own state. Deafening also mutes, as in every voice app. Returns true if anything changed. */
export function patchDevice(data: RoomData, deviceId: string, patch: StatePatch): boolean {
  const d = findDevice(data, deviceId);
  if (!d) return false;
  const before = JSON.stringify([d.muted, d.deafened, d.camera, d.sharing, d.status]);
  // On a stage, only speakers may unmute.
  if (patch.muted !== undefined && (patch.muted || canTalk(data, d.userId))) d.muted = patch.muted;
  if (patch.deafened !== undefined) {
    d.deafened = patch.deafened;
    if (patch.deafened) d.muted = true;
  }
  if (patch.camera !== undefined) d.camera = patch.camera;
  if (patch.sharing !== undefined) d.sharing = patch.sharing;
  if (patch.status !== undefined) d.status = patch.status;
  if (d.muted || d.soundElsewhere) d.speaking = false;
  return JSON.stringify([d.muted, d.deafened, d.camera, d.sharing, d.status]) !== before;
}

/**
 * Speaking on or off, throttled: at most one change per 250 ms per device, and
 * never while muted or while the sound is on another device. Returns true when
 * the change should be broadcast.
 */
export function setSpeaking(data: RoomData, deviceId: string, speaking: boolean, now: number): boolean {
  const d = findDevice(data, deviceId);
  if (!d || d.speaking === speaking) return false;
  if (speaking && (d.muted || d.soundElsewhere || !canTalk(data, d.userId))) return false;
  if (now - d.lastSpeakingAt < SPEAKING_MIN_GAP_MS) return false;
  d.speaking = speaking;
  d.lastSpeakingAt = now;
  return true;
}

/** "Unmute here": this device gets the sound back and the person's other devices lose it. */
export function takeSound(data: RoomData, deviceId: string): boolean {
  const d = findDevice(data, deviceId);
  if (!d) return false;
  let changed = d.soundElsewhere;
  d.soundElsewhere = false;
  for (const other of data.devices) {
    if (other.userId !== d.userId || other.deviceId === deviceId || other.soundElsewhere) continue;
    other.soundElsewhere = true;
    other.speaking = false;
    changed = true;
  }
  return changed;
}

/** Moderation, "Mute for the room": every device of the person is muted. They can unmute themselves. */
export function muteForRoom(data: RoomData, userId: string): number {
  let count = 0;
  for (const d of data.devices) {
    if (d.userId !== userId) continue;
    d.muted = true;
    d.speaking = false;
    count++;
  }
  return count;
}

/**
 * Moderation, "Stop screen share": every device of the person stops sharing, and their screen tracks leave the room's
 * list so nobody pulls them any more. They can share again. Returns how many devices were sharing.
 */
export function stopShare(data: RoomData, userId: string): number {
  let count = 0;
  for (const d of data.devices) {
    if (d.userId !== userId || !d.sharing) continue;
    d.sharing = null;
    d.tracks = d.tracks.filter((t) => t.name !== "screen" && t.name !== "screen_audio");
    count++;
  }
  return count;
}

export function setTracks(data: RoomData, deviceId: string, add: VoiceTrack[], remove: VoiceTrackKind[] | string[]): boolean {
  const d = findDevice(data, deviceId);
  if (!d) return false;
  const drop = new Set<string>([...remove, ...add.map((t) => t.name)]);
  d.tracks = [...d.tracks.filter((t) => !drop.has(t.name)), ...add];
  // A closed screen track ends the share, even if the device's own "not sharing" message was lost.
  if ((remove as string[]).includes("screen")) d.sharing = null;
  return true;
}

/** Which published tracks a viewer may pull: only tracks of devices in this room. */
export function resolveTracks(data: RoomData, wanted: { deviceId: string; name: string }[]): { deviceId: string; name: string; sessionId: string | null }[] {
  return wanted.map((w) => {
    const d = findDevice(data, w.deviceId);
    const ok = d?.tracks.some((t) => t.name === w.name);
    return { deviceId: w.deviceId, name: w.name, sessionId: ok && d ? d.sessionId : null };
  });
}

/** A device says its page went to the background (true) or came back (false). */
export function setAway(data: RoomData, deviceId: string, away: boolean, now: number): boolean {
  const d = findDevice(data, deviceId);
  if (!d) return false;
  if ((d.awayAt != null) === away) return false;
  d.awayAt = away ? now : null;
  return true;
}

export function markConnected(data: RoomData, deviceId: string): boolean {
  const d = findDevice(data, deviceId);
  if (!d) return false;
  d.connectedOnce = true;
  d.disconnectedAt = null;
  return true;
}

export function markDisconnected(data: RoomData, deviceId: string, now: number): boolean {
  const d = findDevice(data, deviceId);
  if (!d || d.disconnectedAt !== null) return false;
  d.disconnectedAt = now;
  d.speaking = false;
  return true;
}

/**
 * Removes devices that missed their heartbeat: a socket closed for more than 30
 * seconds, a socket that never opened within 30 seconds of joining, or an open
 * socket whose last ping is older than 30 seconds. `lastPing` maps device id to
 * the last heartbeat time of its open socket.
 */
export function sweep(data: RoomData, now: number, lastPing: Map<string, number>): string[] {
  return removeWhere(data, (d) => {
    // A device in the background (a phone) gets longer: its timers are paused, so no heartbeat is not a leave.
    const grace = d.awayAt != null ? AWAY_GRACE_MS : RECONNECT_GRACE_MS;
    if (d.disconnectedAt !== null) return now - d.disconnectedAt > grace;
    if (!d.connectedOnce) return now - d.joinedAt > CONNECT_GRACE_MS;
    const ping = lastPing.get(d.deviceId);
    return ping !== undefined && now - ping > grace;
  });
}

// ---------- DM ringing ----------

export function startRing(data: RoomData, callerId: string, calleeIds: string[], video: boolean, now: number): VoiceRing {
  data.ring = { callerId, pendingIds: [...new Set(calleeIds)].filter((id) => id !== callerId), declinedIds: [], video, startedAt: new Date(now).toISOString() };
  return data.ring;
}

/** Someone answered or declined. Ringing stops when nobody is left to ring. */
export function settleRing(data: RoomData, userId: string, answer: "answered" | "declined"): boolean {
  const ring = data.ring;
  if (!ring || !ring.pendingIds.includes(userId)) return false;
  ring.pendingIds = ring.pendingIds.filter((id) => id !== userId);
  if (answer === "declined") ring.declinedIds.push(userId);
  if (ring.pendingIds.length === 0) data.ring = null;
  return true;
}

/** True when the ring ran out (30 seconds) and was cleared. */
export function expireRing(data: RoomData, now: number): string[] {
  if (!data.ring || now - Date.parse(data.ring.startedAt) < RING_MS) return [];
  const missed = data.ring.pendingIds;
  data.ring = null;
  return missed;
}

/** "Call, 12 minutes" for the DM line after a call with two or more people. */
export function callLine(lengthMs: number): string {
  const minutes = Math.max(1, Math.round(lengthMs / 60_000));
  if (minutes < 60) return `Call, ${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `Call, ${hours} hour${hours === 1 ? "" : "s"}${rest ? ` ${rest} minute${rest === 1 ? "" : "s"}` : ""}`;
}

/** The line posted in a channel when its huddle starts. */
export function huddleStartLine(name: string): string {
  return `${name} started a meeting`;
}

/** The line posted in a channel when its huddle ends: "Meeting ended, 12 minutes". */
export function huddleEndLine(lengthMs: number): string {
  return callLine(lengthMs).replace(/^Call,/, "Meeting ended,");
}

// ---------- Voice channel chat ----------
// Only people in the call read and post; the whole chat is deleted when the call ends.

/** The most messages a call keeps; older ones drop off the top. */
export const VOICE_CHAT_KEEP = 200;
/** One message per device at most this often. */
export const VOICE_CHAT_MIN_GAP_MS = 500;

/** Who may post right now: a connected device of someone in the room, not too soon after its last message. */
export function canChat(data: RoomData, deviceId: string, userId: string, now: number, lastAt: number | undefined): boolean {
  const d = findDevice(data, deviceId);
  if (!d || d.userId !== userId || d.disconnectedAt !== null) return false;
  return lastAt === undefined || now - lastAt >= VOICE_CHAT_MIN_GAP_MS;
}

/** Adds a message, keeping the newest VOICE_CHAT_KEEP. Returns the new list. */
export function addChat(log: VoiceChatMessage[], message: VoiceChatMessage): VoiceChatMessage[] {
  const next = [...log, message];
  return next.length > VOICE_CHAT_KEEP ? next.slice(next.length - VOICE_CHAT_KEEP) : next;
}

// ---------- Stage and raised hands ----------

/** False for the audience while a stage is on. */
export function canTalk(data: RoomData, userId: string): boolean {
  return !data.stage || data.speakers.includes(userId);
}

function muteUser(data: RoomData, userId: string): void {
  for (const d of data.devices) {
    if (d.userId !== userId) continue;
    d.muted = true;
    d.speaking = false;
  }
}

/** Someone in the room raises or lowers their own hand. Returns true if anything changed. */
export function setHand(data: RoomData, userId: string, raised: boolean, now: number): boolean {
  if (!data.devices.some((d) => d.userId === userId)) return false;
  const up = data.hands.some((h) => h.userId === userId);
  if (raised === up) return false;
  data.hands = raised ? [...data.hands, { userId, at: now }] : data.hands.filter((h) => h.userId !== userId);
  return true;
}

/**
 * A moderator's stage action. start: the stage begins with the moderator as its only speaker and everyone else
 * muted. end: anyone may unmute again. invite: the person becomes a speaker (their hand goes down; they unmute
 * themselves). audience: back to listening, muted. lower: their hand goes down. Returns true if anything changed.
 */
export function stageAction(data: RoomData, action: "start" | "end" | "invite" | "audience" | "lower", actorId: string, userId?: string): boolean {
  if (action === "start") {
    if (data.stage) return false;
    data.stage = true;
    data.speakers = [actorId];
    for (const id of new Set(data.devices.map((d) => d.userId))) if (id !== actorId) muteUser(data, id);
    return true;
  }
  if (action === "end") {
    if (!data.stage) return false;
    data.stage = false;
    data.speakers = [];
    return true;
  }
  if (!userId || !data.devices.some((d) => d.userId === userId)) return false;
  const hadHand = data.hands.some((h) => h.userId === userId);
  data.hands = data.hands.filter((h) => h.userId !== userId);
  if (action === "lower") return hadHand;
  if (action === "invite") {
    if (!data.stage || data.speakers.includes(userId)) return hadHand;
    data.speakers = [...data.speakers, userId];
    return true;
  }
  // audience
  if (!data.stage) return hadHand;
  data.speakers = data.speakers.filter((id) => id !== userId);
  muteUser(data, userId);
  return true;
}
