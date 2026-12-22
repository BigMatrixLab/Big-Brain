import type { PersonRef } from "./core";

// Voice, video and screen streaming (docs/01-product/voice-and-video-plan.md, decision 0016).
// Live state only: nothing here is stored after a room empties.

/**
 * "lounge" is a voice channel: a standalone room an Admin makes, for one project or
 * for an entity's people (id "lng_..."). "dm" is a DM or group DM call. "channel" is
 * a text channel's room from before voice channels; those can no longer be joined. "guest" is a guest meeting
 * (id "gmt_..."): staff and outside guests who joined with a link (decision 0021).
 */
export type VoiceRoomKind = "channel" | "dm" | "lounge" | "guest";
/** Who a voice channel without a project is for; null means everyone. */
export type VoiceEntityScope = "solutions" | "lab";
/** "music" sends 128 kbps stereo with echo cancellation and noise removal off. */
export type VoiceRoomMode = "voice" | "music";
export type VoiceDeviceKind = "laptop" | "desktop" | "phone" | "tablet";
export type VoiceStatus = "online" | "idle" | "dnd";
export type VoiceTrackKind = "mic" | "camera" | "screen" | "screen_audio";
/** "detail": 1080p up to 15 fps for text. "motion": 720p at 30 fps for video. */
export type VoiceShareMode = "detail" | "motion";

/** A track a device publishes to the SFU. Others pull it by device and name. */
export interface VoiceTrack {
  name: string;
  kind: VoiceTrackKind;
}

/** One device of one person in a room. */
export interface VoiceDevice {
  deviceId: string;
  userId: string;
  kind: VoiceDeviceKind;
  /** "Laptop", "Phone". */
  label: string;
  muted: boolean;
  deafened: boolean;
  /**
   * The two-device rule: the person joined on another device, so this one keeps
   * showing everything but its microphone and sound are off until "Unmute here".
   */
  soundElsewhere: boolean;
  camera: boolean;
  sharing: { mode: VoiceShareMode; audio: boolean } | null;
  speaking: boolean;
  status: VoiceStatus;
  /** False for a few seconds while the device reconnects. */
  connected: boolean;
  tracks: VoiceTrack[];
  joinedAt: string;
}

export interface VoicePerson {
  id: string;
  name: string;
  avatarUrl?: string;
}

/** A DM call that is ringing. */
export interface VoiceRing {
  callerId: string;
  /** People still being rung (not yet answered or declined). */
  pendingIds: string[];
  declinedIds: string[];
  video: boolean;
  startedAt: string;
}

/** Everything a device in the room sees. Sent on the room socket after each change. */
export interface VoiceRoomState {
  roomId: string;
  kind: VoiceRoomKind;
  name: string;
  mode: VoiceRoomMode;
  conversationId: string | null;
  projectId: string | null;
  /** Guest meetings: when the room closes for everyone (Unix ms), and whether guests may chat. */
  endsAt?: number | null;
  guestChat?: boolean;
  /** Guest meetings: the host's switches and who runs the meeting. Absent in other rooms. */
  guest?: GuestControls;
  /** When the first person joined; null while empty. */
  startedAt: string | null;
  people: VoicePerson[];
  devices: VoiceDevice[];
  ring: VoiceRing | null;
  /** Stage: only speakerIds may unmute; everyone else listens and can raise a hand. Voice channels only. */
  stage: boolean;
  speakerIds: string[];
  /** Raised hands, oldest first. Works with or without a stage. */
  hands: VoiceHand[];
}

export interface VoiceHand {
  userId: string;
  at: string;
}

/** A moderator's stage action: start or end the stage, let someone speak, send them back to the audience, or lower a hand. */
export type VoiceStageAction = "start" | "end" | "invite" | "audience" | "lower";

/** A meeting that uses a voice channel as its room, shown on the channel's row (on now, or later today). */
export interface VoiceChannelMeeting {
  id: string;
  title: string;
  start: string;
  end: string;
  /** Everyone expected: the organizer and the people invited. Shown on the waiting-room poster. */
  invited: VoicePerson[];
  /** True when the organizer uploaded a poster; the default poster shows otherwise. */
  hasPoster: boolean;
}

/** Events on the presence socket (/ws/voice/presence): who is in the rooms the viewer can see, as it changes. */
export interface VoicePresenceEvent {
  type: "presence";
  /** Each listed room's people now; an empty list means the room emptied. */
  rooms: Record<string, VoicePresencePerson[]>;
  /** The first event: every watched room is listed, so rooms not in it are empty. */
  full?: boolean;
}

/** Also on the presence socket: the list of voice channels changed (made, renamed, moved, removed, switched off, access). Load it again. */
export interface VoiceChannelsChangedEvent {
  type: "channels";
}

/** One person in a room, for the chat list and lounge list (no joining needed). */
export interface VoicePresencePerson extends VoicePerson {
  speaking: boolean;
  muted: boolean;
  camera: boolean;
  sharing: boolean;
  devices: number;
}

export interface VoiceRoomSummary {
  roomId: string;
  kind: VoiceRoomKind;
  name: string;
  enabled: boolean;
  mode: VoiceRoomMode;
  conversationId: string | null;
  people: VoicePresencePerson[];
  /** The viewer may switch the room on or off, change its mode, and moderate. */
  canManage: boolean;
  canModerate: boolean;
  /** The viewer may invite any active person into this channel meeting (a project's Lead or Overseer, Admins). */
  canInvite: boolean;
}

/** GET /v1/voice/channels: one voice channel and who is in it. */
export interface VoiceChannel {
  /** The room id ("lng_..."), used with /v1/voice/rooms/:id. */
  id: string;
  name: string;
  /** Set for a project's voice channel: its members, Admins and Superadmins use it. */
  projectId: string | null;
  projectName: string | null;
  /** Voice channels without a project: the entity whose people use it; null means everyone. */
  entityScope: VoiceEntityScope | null;
  position: number;
  /** The Chat sidebar category it sits in (the ids of ChannelGroups.categories). */
  categoryId: string;
  /** The meeting booked in this voice channel that is on now or starts within 12 hours, if the viewer can see it. */
  meeting: VoiceChannelMeeting | null;
  enabled: boolean;
  mode: VoiceRoomMode;
  /** Only the people an Admin chose (plus Admins and Superadmins) use it. */
  inviteOnly: boolean;
  summary: VoiceRoomSummary;
}

/** Who a meeting room is for: everyone, one entity, one project's members, or only people an Admin chose. */
export type VoiceAudience = "everyone" | "solutions" | "lab" | "project" | "people";

/** GET /v1/voice/rooms/:id/access (Admins and Superadmins): who may use a meeting room. */
export interface VoiceRoomAccess {
  roomId: string;
  audience: VoiceAudience;
  projectId: string | null;
  projectName: string | null;
  /** "people": the people who may join. Admins and Superadmins always may. */
  allowed: PersonRef[];
  /** Kept out whatever the audience. Superadmins cannot be blocked. */
  blocked: PersonRef[];
  /** People the viewer cannot block: Superadmins, and the viewer. */
  cannotBlockIds: string[];
}

/** PUT /v1/voice/rooms/:id/access. */
export interface VoiceRoomAccessInput {
  audience: VoiceAudience;
  /** "project": the project whose members use it. */
  projectId?: string | null;
  allowedIds: string[];
  blockedIds: string[];
}

/** POST /v1/voice/channels (Admins and Superadmins). */
export interface VoiceChannelCreate {
  name: string;
  projectId?: string | null;
  /** Ignored when projectId is set: a project's voice channel follows the project. */
  entityScope?: VoiceEntityScope | null;
}

/** GET /v1/voice: whether voice is set up, and the viewer's own call settings. */
export interface VoiceStatusInfo {
  configured: boolean;
  /** Only Superadmins get the setup guide's address while voice is off. */
  setupUrl: string | null;
  doNotDisturb: boolean;
}

export interface IceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/** POST /v1/voice/rooms/:id/join */
export interface VoiceJoinResult {
  room: VoiceRoomState;
  deviceId: string;
  /** The Realtime SFU session for this device. */
  sessionId: string;
  iceServers: IceServer[];
  /** Opens /ws/voice/rooms/:id; valid for 10 minutes, bound to this person, device and room. */
  socketToken: string;
  /** Other devices of the viewer whose sound moved here. */
  handedOff: string[];
}

export interface SessionDescriptionInit {
  type: "offer" | "answer";
  sdp: string;
}

export interface VoicePullResult {
  /** Present when the browser must answer a new offer (then PUT renegotiate). */
  offer: SessionDescriptionInit | null;
  tracks: { deviceId: string; name: string; mid: string | null; problem: string | null }[];
}

/** "stop_share" ends the person's screen share; they can share again. "move" is for meeting rooms only. */
export type VoiceModerationAction = "mute" | "disconnect" | "move" | "stop_share";

/**
 * A message in a voice channel's chat. Only people in the call read and post it, and it is deleted when the call ends
 * (the last person leaves). Nothing is kept anywhere else.
 */
export interface VoiceChatMessage {
  id: string;
  userId: string;
  name: string;
  avatarUrl?: string;
  text: string;
  at: string;
}

/** Events on the room socket, server to browser. */
export type VoiceRoomEvent =
  | { type: "room"; room: VoiceRoomState }
  | { type: "speaking"; deviceId: string; speaking: boolean }
  | { type: "sound"; deviceId: string; userId: string; soundId: string }
  | { type: "moderated"; action: VoiceModerationAction; byName: string; toRoomId?: string }
  /** "timeout": the device missed its heartbeat (a phone paused in the background) and was dropped; it may join again. */
  | { type: "closed"; reason: "left" | "disabled" | "ended" | "removed" | "timeout" }
  /** Guest meetings: the end time is near; the room closes for everyone at `at` (ISO 8601). */
  | { type: "ending"; at: string }
  /** Voice channels: a new chat message, and the whole chat so far when this socket opens. */
  | { type: "chat"; message: VoiceChatMessage }
  | { type: "chat_history"; messages: VoiceChatMessage[] };

/** Messages on the room socket, browser to server. */
export type VoiceClientMessage =
  | { type: "state"; muted?: boolean; deafened?: boolean; camera?: boolean; sharing?: { mode: VoiceShareMode; audio: boolean } | null; status?: VoiceStatus }
  | { type: "speaking"; speaking: boolean }
  | { type: "take_sound" }
  | { type: "sound"; soundId: string }
  | { type: "chat"; text: string }
  | { type: "hand"; raised: boolean }
  /** The page went to the background (true) or came back (false). A phone keeps its place longer while away. */
  | { type: "away"; away: boolean };

/** Events on the person's own line socket (/ws/voice/line): ringing on every device. */
export type VoiceLineEvent =
  | { type: "ring"; roomId: string; conversationId: string; caller: VoicePerson; video: boolean; startedAt: string }
  | { type: "ring_ended"; roomId: string; reason: "answered" | "declined" | "cancelled" | "missed" };

// ---------- Guest meetings (decision 0021) ----------

export type GuestAccessMode = "anyone" | "approval";
/** "upcoming": before its start time. "live": open now. "ended": the host ended it or its end time passed. */
export type GuestMeetingState = "upcoming" | "live" | "ended";

/** What the public join page shows before anyone enters a name. No host details beyond a first name. */
export interface GuestMeetingInfo {
  /** The room id. Lets a signed-in staff member go to the room instead of joining as a guest. */
  id: string;
  /** Cloudflare Turnstile's public site key when the check is on; the join page shows the widget. */
  turnstileSiteKey: string | null;
  title: string;
  hostName: string;
  needsPassword: boolean;
  accessMode: GuestAccessMode;
  startsAt: string | null;
  endsAt: string | null;
  /** "open": can join now (or wait to be admitted). "early": the host has not opened it yet. "ended": the link is closed. */
  state: "open" | "early" | "ended";
}

/** What the host and Superadmins see. */
export interface GuestMeeting {
  id: string;
  title: string;
  hostId: string;
  hostName: string;
  startsAt: string | null;
  endsAt: string | null;
  accessMode: GuestAccessMode;
  maxPeople: number;
  guestChat: boolean;
  joinMuted: boolean;
  /** The password, for the host to copy. Null when the meeting has none. */
  password: string | null;
  /** The shareable link, with the password left out. */
  joinUrl: string;
  state: GuestMeetingState;
  createdAt: string;
}

/** A guest in the waiting room. */
export interface GuestWaiting {
  guestId: string;
  name: string;
  at: string;
}

/** POST /v1/guest-meetings/join. The token goes in the X-Guest-Token header on room calls and in ?guest= on the socket. */
export interface GuestJoinResult {
  status: "waiting" | "admitted" | "denied";
  guestToken: string;
  guestId: string;
  name: string;
  /** The room to join with /v1/voice/rooms/:roomId/join (admitted only). */
  roomId: string;
  title: string;
}

/** Live controls of a guest meeting, kept in its room (decision 0021). */
export interface GuestControls {
  hostId: string;
  /** Co-hosts: people (staff or guests) the host gave the same controls, except ending the meeting for others' links. */
  coHosts: string[];
  /** New guests are turned away at the link. */
  locked: boolean;
  /** Only the host and co-hosts may share a screen. */
  shareHostOnly: boolean;
  /** Chat is off for everyone except the host and co-hosts. */
  chatOff: boolean;
  /** Guests cannot unmute. */
  guestMicsOff: boolean;
  /** Guests cannot turn their camera on. */
  guestCamsOff: boolean;
  /** One person shown large to everyone. */
  spotlightId: string | null;
}

export type GuestControlSwitch = "share" | "chat" | "guestMics" | "guestCams";

/** POST /v1/guest-meetings/:id/controls */
export type GuestControlInput =
  | { action: "mute_all" }
  | { action: "admit_all" }
  | { action: "lock"; on: boolean }
  | { action: "switch"; name: GuestControlSwitch; allowed: boolean }
  | { action: "spotlight"; userId: string | null }
  | { action: "cohost"; userId: string; on: boolean }
  | { action: "block"; userId: string };

/** GET /v1/guest-meetings/usage (Superadmins): this month's guest meetings, to compare with the free Realtime allowance. */
export interface GuestUsage {
  /** "2026-12", Dhaka month. */
  month: string;
  meetings: number;
  hours: number;
  /** An upper estimate: the busiest moment of each meeting times its length. */
  personHours: number;
  estimatedGb: number;
  freeGb: number;
}
