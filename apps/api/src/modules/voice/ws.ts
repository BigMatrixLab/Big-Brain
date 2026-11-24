import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { HttpError, forbidden } from "../../common/errors";
import { requireViewer } from "../../common/session";
import { originAllowed } from "../chat/ws";
import { lineStub, requireRoom, roomStub } from "./access";
import { requireVoiceConfig } from "./realtime";
import { verifySocketToken } from "./token";

/**
 * Voice sockets (docs/07-api, "Voice"):
 *  - GET /ws/voice/rooms/:id?device=&token= : the room's live state, both ways.
 *    Needs the session cookie and the join's short-lived token for this device.
 *  - GET /ws/voice/line : the person's own line, where DM calls ring.
 */
export const voiceWsRoutes = new Hono<AppEnv>();

function assertUpgrade(upgrade: string | undefined): void {
  if (upgrade?.toLowerCase() !== "websocket") throw new HttpError("invalid_input", "This address is for live updates. Open it from the app.", 426);
}

voiceWsRoutes.get("/ws/voice/rooms/:id", async (c) => {
  assertUpgrade(c.req.header("upgrade"));
  if (!originAllowed(c)) forbidden("This connection must come from Big Brain itself.");
  const viewer = requireViewer(c);
  requireVoiceConfig(c.env);
  const deviceId = c.req.query("device") ?? "";
  const token = c.req.query("token") ?? "";
  const access = await requireRoom(c, viewer, c.req.param("id"));
  if (!(await verifySocketToken(c.env.AUTH_SECRET, token, access.meta.roomId, viewer.id, deviceId))) {
    forbidden("This room link expired. Join the room again.");
  }
  const headers = new Headers(c.req.raw.headers);
  // Set by the Worker only: the Durable Object trusts these, never the browser's own.
  headers.set("x-user-id", viewer.id);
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
