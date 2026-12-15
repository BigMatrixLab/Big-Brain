import { schema } from "@big-brain/db";
import { and, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { HttpError, forbidden } from "../../common/errors";
import { requireViewer } from "../../common/session";
import { originAllowed } from "../chat/ws";
import { directoryStub, lineStub, roomStub } from "./access";
import { requireRoomActor } from "./actor";
import { visibleChannels } from "./channel-routes";
import { requireVoiceConfig } from "./realtime";
import { verifySocketToken } from "./token";

/**
 * Voice sockets (docs/07-api, "Voice"):
 *  - GET /ws/voice/rooms/:id?device=&token= : the room's live state, both ways.
 *    Needs the session cookie and the join's short-lived token for this device.
 *  - GET /ws/voice/line : the person's own line, where DM calls ring.
 *  - GET /ws/voice/presence : who is in the voice channels and DM calls the person can see, pushed as it changes.
 */
export const voiceWsRoutes = new Hono<AppEnv>();

function assertUpgrade(upgrade: string | undefined): void {
  if (upgrade?.toLowerCase() !== "websocket") throw new HttpError("invalid_input", "This address is for live updates. Open it from the app.", 426);
}

voiceWsRoutes.get("/ws/voice/rooms/:id", async (c) => {
  assertUpgrade(c.req.header("upgrade"));
  if (!originAllowed(c)) forbidden("This connection must come from Big Brain itself.");
  const deviceId = c.req.query("device") ?? "";
  const token = c.req.query("token") ?? "";
  const actor = await requireRoomActor(c, c.req.param("id"));
  requireVoiceConfig(c.env);
  const { access } = actor;
  if (!(await verifySocketToken(c.env.AUTH_SECRET, token, access.meta.roomId, actor.userId, deviceId))) {
    forbidden("This room link expired. Join the room again.");
  }
  const headers = new Headers(c.req.raw.headers);
  // Set by the Worker only: the Durable Object trusts these, never the browser's own.
  headers.set("x-user-id", actor.userId);
  headers.set("x-device-id", deviceId);
  return roomStub(c.env, access.meta.roomId).fetch(new Request(c.req.url, { method: "GET", headers }));
});

voiceWsRoutes.get("/ws/voice/line", async (c) => {
  assertUpgrade(c.req.header("upgrade"));
  if (!originAllowed(c)) forbidden("This connection must come from Big Brain itself.");
  const viewer = requireViewer(c);
  requireVoiceConfig(c.env);
  return lineStub(c.env, viewer.id).fetch(new Request(c.req.url, { method: "GET", headers: c.req.raw.headers }));
});

/** The most rooms one presence socket watches (voice channels first, then DMs). */
const WATCH_MAX = 250;

voiceWsRoutes.get("/ws/voice/presence", async (c) => {
  assertUpgrade(c.req.header("upgrade"));
  if (!originAllowed(c)) forbidden("This connection must come from Big Brain itself.");
  const viewer = requireViewer(c);
  requireVoiceConfig(c.env);
  const db = c.var.db;
  // The rooms the person may see now. When the channel list changes, every socket hears "channels" (announceVoiceChannels);
  // the browser reloads its list and, its rooms having changed, opens the socket again with the new ones.
  const channels = (await visibleChannels(c, viewer)).map((l) => l.row.id);
  const dms = await db
    .select({ id: schema.conversations.id })
    .from(schema.conversationMembers)
    .innerJoin(schema.conversations, eq(schema.conversations.id, schema.conversationMembers.conversationId))
    .where(and(eq(schema.conversationMembers.userId, viewer.id), isNull(schema.conversationMembers.leftAt), eq(schema.conversations.kind, "dm")))
    .all();
  const rooms = [...new Set([...channels, ...dms.map((d) => d.id)])].slice(0, WATCH_MAX);
  const headers = new Headers(c.req.raw.headers);
  headers.set("x-user-id", viewer.id);
  headers.set("x-rooms", JSON.stringify(rooms));
  return directoryStub(c.env).fetch(new Request(c.req.url, { method: "GET", headers }));
});
