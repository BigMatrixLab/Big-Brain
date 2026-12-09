import { DurableObject } from "cloudflare:workers";
import type { VoiceChannelsChangedEvent, VoicePresenceEvent, VoicePresencePerson, VoiceRoomState } from "@big-brain/types";
import type { Env } from "../env";

/*
 * Who is in which voice room, for the chat list and the voice channel list (one object, "main"). Each VoiceRoom
 * pushes its people here when they change (join, leave, mute, camera, live), so listing 40 rooms costs one Durable
 * Object request instead of 40. Live state only: an empty room is removed.
 *
 * Browsers also keep a presence socket here (/ws/voice/presence). The Worker checks which rooms the person may see
 * and passes that list in; every change to one of those rooms is pushed to them at once. Speaking changes are
 * pushed too (forwarded by the room at most a few times a second) but never stored.
 */

interface Watcher {
  userId: string;
  /** Storage key of the rooms this socket may see ("watch:<key>"). The attachment has a 2 KB cap, so the list is stored. */
  key: string;
}

export class VoiceDirectory extends DurableObject<Env> {
  private rooms = new Map<string, VoicePresencePerson[]>();
  /** Rooms each socket watches, loaded from storage on first use after a hibernation. */
  private readonly watched = new Map<string, Set<string>>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.get<Record<string, VoicePresencePerson[]>>("rooms");
      this.rooms = new Map(Object.entries(stored ?? {}));
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async update(roomId: string, people: VoicePresencePerson[]): Promise<void> {
    if (people.length === 0) this.rooms.delete(roomId);
    else this.rooms.set(roomId, people);
    await this.ctx.storage.put("rooms", Object.fromEntries(this.rooms));
    await this.push(roomId, people);
  }

  /** Who is speaking now: pushed to the watchers, not stored (it changes too often). */
  async speaking(roomId: string, people: VoicePresencePerson[]): Promise<void> {
    await this.push(roomId, people);
  }

  /**
   * The list of voice channels changed: every presence socket hears it and its browser loads the list again (which
   * also reopens the socket with the rooms it may see now). Says nothing about which room, so nobody learns of a
   * room they cannot see.
   */
  async channelsChanged(): Promise<void> {
    const text = JSON.stringify({ type: "channels" } satisfies VoiceChannelsChangedEvent);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(text);
      } catch {
        // Closing socket; the browser reconnects and loads the list then.
      }
    }
  }

  async read(roomIds: string[]): Promise<Record<string, VoicePresencePerson[]>> {
    return Object.fromEntries(roomIds.flatMap((id) => (this.rooms.has(id) ? [[id, this.rooms.get(id) as VoicePresencePerson[]]] : [])));
  }

  // ---------- Presence sockets ----------

  private async roomsOf(info: Watcher): Promise<Set<string>> {
    let set = this.watched.get(info.key);
    if (!set) {
      set = new Set((await this.ctx.storage.get<string[]>(`watch:${info.key}`)) ?? []);
      this.watched.set(info.key, set);
    }
    return set;
  }

  private async push(roomId: string, people: VoicePresencePerson[]): Promise<void> {
    const text = JSON.stringify({ type: "presence", rooms: { [roomId]: people } } satisfies VoicePresenceEvent);
    for (const ws of this.ctx.getWebSockets()) {
      const info = ws.deserializeAttachment() as Watcher | null;
      if (!info || !(await this.roomsOf(info)).has(roomId)) continue;
      try {
        ws.send(text);
      } catch {
        // Closing socket; the browser reconnects.
      }
    }
  }

  /** The Worker has checked the session and passes the rooms the person may see in x-rooms (a JSON list). */
  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const userId = request.headers.get("x-user-id");
    let rooms: string[] = [];
    try {
      rooms = (JSON.parse(request.headers.get("x-rooms") ?? "[]") as unknown[]).filter((r): r is string => typeof r === "string");
    } catch {
      return new Response("Bad room list", { status: 400 });
    }
    if (!userId) return new Response("No person", { status: 400 });
    const key = crypto.randomUUID();
    await this.ctx.storage.put(`watch:${key}`, rooms);
    this.watched.set(key, new Set(rooms));
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ userId, key } satisfies Watcher);
    const now = Object.fromEntries(rooms.map((id) => [id, this.rooms.get(id) ?? []]));
    server.send(JSON.stringify({ type: "presence", rooms: now, full: true } satisfies VoicePresenceEvent));
    return new Response(null, { status: 101, webSocket: client });
  }

  override async webSocketMessage(): Promise<void> {
    // Browsers only ping (answered automatically).
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    const info = ws.deserializeAttachment() as Watcher | null;
    if (info) {
      this.watched.delete(info.key);
      await this.ctx.storage.delete(`watch:${info.key}`);
    }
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

/** Who is in a room, one entry per person (devices folded together). */
export function presence(state: Pick<VoiceRoomState, "people" | "devices">): VoicePresencePerson[] {
  return state.people.map((p) => {
    const devices = state.devices.filter((d) => d.userId === p.id);
    const live = devices.filter((d) => !d.soundElsewhere);
    return {
      ...p,
      speaking: devices.some((d) => d.speaking),
      muted: live.length > 0 && live.every((d) => d.muted),
      camera: devices.some((d) => d.camera),
      sharing: devices.some((d) => d.sharing !== null),
      devices: devices.length,
    };
  });
}
