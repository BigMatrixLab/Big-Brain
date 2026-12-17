import type {
  SessionDescriptionInit,
  VoiceChannel,
  VoiceChannelCreate,
  VoiceClientMessage,
  VoiceJoinResult,
  VoiceChannelMeeting,
  VoiceLineEvent,
  VoicePresenceEvent,
  VoiceStageAction,
  VoiceModerationAction,
  VoicePullResult,
  VoiceRoomEvent,
  VoiceRoomMode,
  VoiceRoomState,
  VoiceRoomSummary,
  VoiceRoomAccess,
  VoiceRoomAccessInput,
  VoiceStatusInfo,
  VoiceTrackKind,
} from "@big-brain/types";
import type { Http } from "../http";
import { apiUrl, getGuestToken, qs } from "../http";
import { mockVoiceApi } from "./voice-mock";

/*
 * Voice channels, DM calls and their sockets (docs/07-api, "Voice"). Media goes
 * browser to Cloudflare Realtime; these calls only negotiate it. The mock keeps
 * rooms in memory with a few demo people, so the whole UI works without media.
 */

export interface VoiceRoomDetail {
  summary: VoiceRoomSummary;
  room: VoiceRoomState;
  /** Why the viewer cannot join, or null. */
  joinProblem: string | null;
  /** Voice channels: the meeting held here that is on now or starts within 12 hours, if the viewer can see it. */
  meeting?: VoiceChannelMeeting | null;
}

export interface VoiceJoinInput {
  deviceId: string;
  kind: "laptop" | "desktop" | "phone" | "tablet";
  muted: boolean;
  status: "online" | "idle" | "dnd";
}

interface DeviceSession {
  deviceId: string;
  sessionId: string;
}

/** A live room socket. `send` queues nothing: a message sent while reconnecting is dropped. */
export interface VoiceRoomConnection {
  send(message: VoiceClientMessage): void;
  /** `LEFT_CLOSE_CODE` (from @big-brain/shared) tells the room the person left on purpose: it removes them at once, with no reconnect grace. */
  close(code?: number): void;
}

export interface VoiceRoomHandlers {
  onEvent(event: VoiceRoomEvent): void;
  /** "open" after each (re)connect; "lost" when a reconnect is needed; "failed" when the room refused the socket. */
  onStatus(status: "open" | "lost" | "failed"): void;
}

export interface VoiceApi {
  status(): Promise<VoiceStatusInfo>;
  /** Who is in each DM's call, for the chat list (up to 40). Text channels have no room any more and are left out. */
  rooms(conversationIds: string[]): Promise<VoiceRoomSummary[]>;
  /** The voice channels the viewer can see, project ones first, each with who is in it. */
  channels(): Promise<VoiceChannel[]>;
  /** Admins and Superadmins. A project's channel is for its members. */
  createChannel(input: VoiceChannelCreate): Promise<VoiceChannel>;
  /** Admins and Superadmins. Sends everyone in it out. */
  deleteChannel(roomId: string): Promise<void>;
  /** @deprecated Older name: the voice channels as room summaries. Use channels(). */
  lounges(): Promise<VoiceRoomSummary[]>;
  /** @deprecated Use createChannel({ name }). */
  createLounge(name: string): Promise<VoiceRoomSummary>;
  /** @deprecated Use deleteChannel(). */
  deleteLounge(roomId: string): Promise<void>;
  room(roomId: string): Promise<VoiceRoomDetail>;
  /** Voice channels only (Admins and Superadmins): switch, mode, name and list position. */
  updateRoom(roomId: string, patch: { enabled?: boolean; mode?: VoiceRoomMode; name?: string; position?: number }): Promise<VoiceRoomSummary>;
  /** Meeting rooms (Admins and Superadmins): who it is for, its allow list and its block list. */
  roomAccess(roomId: string): Promise<VoiceRoomAccess>;
  /** Changes who may use a meeting room, audited; anyone inside who may no longer use it is sent out. */
  setRoomAccess(roomId: string, input: VoiceRoomAccessInput): Promise<VoiceRoomAccess>;
  join(roomId: string, input: VoiceJoinInput): Promise<VoiceJoinResult>;
  leave(roomId: string, deviceId: string, everywhere?: boolean): Promise<void>;
  /** Leave sent as the page closes (fetch with keepalive, so it outlives the tab). Fire and forget. */
  leaveOnUnload(roomId: string, deviceId: string): void;
  publish(roomId: string, s: DeviceSession, offer: SessionDescriptionInit, tracks: { mid: string; name: VoiceTrackKind }[]): Promise<SessionDescriptionInit>;
  pull(roomId: string, s: DeviceSession, tracks: { deviceId: string; name: VoiceTrackKind; rid?: "f" | "h" | "q" | "p" }[]): Promise<VoicePullResult>;
  renegotiate(roomId: string, s: DeviceSession, answer: SessionDescriptionInit): Promise<void>;
  closeTracks(roomId: string, s: DeviceSession, mids: string[], unpublish: VoiceTrackKind[], offer?: SessionDescriptionInit): Promise<SessionDescriptionInit | null>;
  setLayer(roomId: string, s: DeviceSession, mid: string, rid: "f" | "h" | "q" | "p"): Promise<void>;
  moderate(roomId: string, action: VoiceModerationAction, userId: string, toRoomId?: string): Promise<void>;
  /** A project's Lead or Overseer (or an Admin) invites any active person into the channel's running meeting. */
  invite(roomId: string, userId: string): Promise<void>;
  call(conversationId: string, video: boolean): Promise<{ room: VoiceRoomState; ringing: string[]; doNotDisturb: string[] }>;
  answer(roomId: string): Promise<void>;
  decline(roomId: string): Promise<void>;
  cancelCall(roomId: string): Promise<void>;
  setDoNotDisturb(on: boolean): Promise<boolean>;
  connectRoom(roomId: string, deviceId: string, token: string, handlers: VoiceRoomHandlers): VoiceRoomConnection;
  /** The person's own line, where DM calls ring. Reconnects by itself; call the result to stop. */
  connectLine(onEvent: (event: VoiceLineEvent) => void): () => void;
  /**
   * Who is in the voice channels and DM calls the viewer can see, pushed as it changes. `onChannels`: the list of
   * voice channels changed (made, renamed, moved, removed, switched off, access changed); load it again. Reconnects by
   * itself; call the result to stop.
   */
  connectPresence(onEvent: (event: VoicePresenceEvent) => void, onChannels?: () => void): () => void;
  /** The stage in a voice channel (Admins, Superadmins and the project's lead). */
  stage(roomId: string, action: VoiceStageAction, userId?: string): Promise<VoiceRoomState>;
}

export { mockVoiceApi };

// ---------- Sockets ----------

const PING_MS = 15_000;

interface LiveSocket {
  onopen: (() => void) | null;
  onmessage: ((message: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  send(data: string): void;
  close(code?: number): void;
  readyState: number;
}

function wsUrl(baseUrl: string, path: string): string {
  const url = new URL(path, new URL(baseUrl).origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

/**
 * A socket that pings every 15 seconds (the room's heartbeat) and reconnects
 * with backoff. `onClose` returns false to stop reconnecting.
 */
function keepOpen(url: string, onMessage: (data: unknown) => void, onOpen: () => void, onClose: (code: number, opened: boolean) => boolean) {
  let socket: LiveSocket | null = null;
  let stopped = false;
  let retryMs = 1000;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let ping: ReturnType<typeof setInterval> | undefined;

  const connect = () => {
    if (stopped || typeof WebSocket === "undefined") return;
    const live = new WebSocket(url) as unknown as LiveSocket;
    socket = live;
    let opened = false;
    live.onopen = () => {
      opened = true;
      retryMs = 1000;
      ping = setInterval(() => live.readyState === 1 && live.send("ping"), PING_MS);
      onOpen();
    };
    live.onmessage = (message) => {
      if (message.data === "pong") return;
      try {
        onMessage(JSON.parse(String(message.data)));
      } catch {
        // Not JSON; ignore.
      }
    };
    live.onclose = (event) => {
      if (ping) clearInterval(ping);
      if (stopped || !onClose(event.code, opened)) return;
      retry = setTimeout(connect, retryMs);
      retryMs = Math.min(retryMs * 2, 30_000);
    };
  };
  connect();
  return {
    send(data: string) {
      if (socket?.readyState === 1) socket.send(data);
    },
    stop(code = 1000) {
      stopped = true;
      if (retry) clearTimeout(retry);
      if (ping) clearInterval(ping);
      socket?.close(code);
    },
  };
}

// ---------- HTTP ----------

export function httpVoiceApi(http: Http): VoiceApi {
  const room = (id: string) => `/v1/voice/rooms/${encodeURIComponent(id)}`;
  return {
    status: () => http.get("/v1/voice"),
    rooms: async (ids) => (ids.length === 0 ? [] : (await http.get<{ items: VoiceRoomSummary[] }>(`/v1/voice/rooms${qs({ conversationIds: ids.slice(0, 40).join(",") })}`)).items),
    channels: async () => (await http.get<{ items: VoiceChannel[] }>("/v1/voice/channels")).items,
    createChannel: (input) => http.post("/v1/voice/channels", input),
    deleteChannel: async (id) => {
      await http.delete(`/v1/voice/channels/${encodeURIComponent(id)}`);
    },
    lounges: async () => (await http.get<{ items: VoiceRoomSummary[] }>("/v1/voice/lounges")).items,
    createLounge: (name) => http.post("/v1/voice/lounges", { name }),
    deleteLounge: async (id) => {
      await http.delete(`/v1/voice/lounges/${encodeURIComponent(id)}`);
    },
    room: (id) => http.get(room(id)),
    updateRoom: (id, patch) => http.patch(room(id), patch),
    roomAccess: (id) => http.get(`${room(id)}/access`),
    setRoomAccess: (id, input) => http.put(`${room(id)}/access`, input),
    join: (id, input) => http.post(`${room(id)}/join`, input),
    leave: async (id, deviceId, everywhere = false) => {
      await http.post(`${room(id)}/leave`, { deviceId, everywhere });
    },
    leaveOnUnload: (id, deviceId) => {
      try {
        void fetch(apiUrl(http.baseUrl, `${room(id)}/leave`), {
          method: "POST",
          credentials: "include",
          keepalive: true,
          headers: { "content-type": "application/json", ...(getGuestToken() ? { "x-guest-token": getGuestToken() as string } : {}) },
          body: JSON.stringify({ deviceId, everywhere: false }),
        } as RequestInit).catch(() => undefined);
      } catch {
        // The page is closing; nothing more to do.
      }
    },
    publish: async (id, s, offer, tracks) => (await http.post<{ answer: SessionDescriptionInit }>(`${room(id)}/tracks/publish`, { ...s, offer, tracks })).answer,
    pull: (id, s, tracks) => http.post(`${room(id)}/tracks/pull`, { ...s, tracks }),
    renegotiate: async (id, s, answer) => {
      await http.post(`${room(id)}/tracks/renegotiate`, { ...s, answer });
    },
    closeTracks: async (id, s, mids, unpublish, offer) => (await http.post<{ answer: SessionDescriptionInit | null }>(`${room(id)}/tracks/close`, { ...s, mids, unpublish, ...(offer ? { offer } : {}) })).answer,
    setLayer: async (id, s, mid, rid) => {
      await http.post(`${room(id)}/tracks/layer`, { ...s, mid, rid });
    },
    moderate: async (id, action, userId, toRoomId) => {
      await http.post(`${room(id)}/moderation`, { action, userId, ...(toRoomId ? { toRoomId } : {}) });
    },
    invite: async (id, userId) => {
      await http.post(`${room(id)}/invite`, { userId });
    },
    call: (conversationId, video) => http.post("/v1/voice/calls", { conversationId, video }),
    answer: async (id) => {
      await http.post(`/v1/voice/calls/${encodeURIComponent(id)}/answer`);
    },
    decline: async (id) => {
      await http.post(`/v1/voice/calls/${encodeURIComponent(id)}/decline`);
    },
    cancelCall: async (id) => {
      await http.post(`/v1/voice/calls/${encodeURIComponent(id)}/cancel`);
    },
    setDoNotDisturb: async (on) => (await http.put<{ doNotDisturb: boolean }>("/v1/voice/me", { doNotDisturb: on })).doNotDisturb,
    connectRoom: (id, deviceId, token, handlers) => {
      const url = wsUrl(http.baseUrl, `/ws/voice/rooms/${encodeURIComponent(id)}?device=${encodeURIComponent(deviceId)}&token=${encodeURIComponent(token)}${getGuestToken() ? `&guest=${encodeURIComponent(getGuestToken() as string)}` : ""}`);
      const socket = keepOpen(
        url,
        (data) => {
          if (data && typeof data === "object" && "type" in data) handlers.onEvent(data as VoiceRoomEvent);
        },
        () => handlers.onStatus("open"),
        (code, opened) => {
          // 4000: the room closed this device (left, moved, switched off). 4001: replaced by a newer socket.
          if (code === 4000 || code === 4001) return false;
          // Refused before opening: the token expired or the device is gone. The engine joins again.
          handlers.onStatus(opened ? "lost" : "failed");
          return opened;
        },
      );
      return { send: (message) => socket.send(JSON.stringify(message)), close: (code) => socket.stop(code) };
    },
    stage: async (id, action, userId) => (await http.post<{ room: VoiceRoomState }>(`/v1/voice/rooms/${encodeURIComponent(id)}/stage`, { action, ...(userId ? { userId } : {}) })).room,
    connectPresence: (onEvent, onChannels) => {
      const socket = keepOpen(
        wsUrl(http.baseUrl, "/ws/voice/presence"),
        (data) => {
          const type = data && typeof data === "object" ? (data as { type?: unknown }).type : undefined;
          if (type === "presence") onEvent(data as VoicePresenceEvent);
          else if (type === "channels") onChannels?.();
        },
        () => undefined,
        () => true,
      );
      return () => socket.stop();
    },
    connectLine: (onEvent) => {
      const socket = keepOpen(
        wsUrl(http.baseUrl, "/ws/voice/line"),
        (data) => {
          if (data && typeof data === "object" && "type" in data) onEvent(data as VoiceLineEvent);
        },
        () => undefined,
        () => true,
      );
      return () => socket.stop();
    },
  };
}
