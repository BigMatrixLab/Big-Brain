import { DurableObject } from "cloudflare:workers";
import type { VoiceLineEvent } from "@big-brain/types";
import type { Env } from "../env";

/*
 * One Durable Object per person: their "line" for DM calls. Every signed-in tab
 * keeps a hibernating socket here (/ws/voice/line) while voice is set up, so a
 * call rings on all of the person's devices at once, and answering on one stops
 * the others. It also keeps the person's Do not disturb switch. Nothing about
 * calls is stored.
 */
export class VoiceLine extends DurableObject<Env> {
  private dnd = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.dnd = (await ctx.storage.get<boolean>("dnd")) ?? false;
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  async doNotDisturb(): Promise<boolean> {
    return this.dnd;
  }

  async setDoNotDisturb(on: boolean): Promise<boolean> {
    this.dnd = on;
    await this.ctx.storage.put("dnd", on);
    return on;
  }

  /** Sends an event to every open tab of the person. Returns how many got it. */
  async deliver(event: VoiceLineEvent): Promise<number> {
    let sent = 0;
    const text = JSON.stringify(event);
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.send(text);
        sent++;
      } catch {
        // Closing socket.
      }
    }
    return sent;
  }

  override async fetch(request: Request): Promise<Response> {
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return new Response("Expected a WebSocket", { status: 426 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  override async webSocketMessage(): Promise<void> {
    // Browsers only ping (answered automatically).
  }

  override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    try {
      ws.close(code === 1005 || code === 1006 || code < 1000 ? 1000 : code);
    } catch {
      // Already closed.
    }
  }
}
