import { Hono, type Context } from "hono";
import type { AppEnv } from "../../env";
import { HttpError } from "../../common/errors";
import { apiOrigin } from "../../common/people";
import { requireViewer } from "../../common/session";
import { isDev } from "../../env";
import { requireAccess } from "./access";
import { isDemo } from "./do-client";

/**
 * GET /ws/conversations/:id (WebSocket upgrade, docs/07-api). The session cookie and
 * conversation access are checked here; the Durable Object then keeps the socket and
 * pushes `message`, `message_updated` and `typing` events. Browsers send only typing.
 */
export const wsRoutes = new Hono<AppEnv>();

/** Same origins as the REST guard: the app itself, APP_URL and, in development, the Next dev server. */
export function originAllowed(c: Context<AppEnv>): boolean {
  const origin = c.req.header("origin");
  if (origin === undefined) return true;
  const allowed = new Set([new URL(c.req.url).origin]);
  try {
    allowed.add(new URL(c.env.APP_URL).origin);
  } catch {
    // APP_URL not set.
  }
  if (isDev(c.env) && c.env.DEV_WEB_ORIGIN) allowed.add(c.env.DEV_WEB_ORIGIN);
  return allowed.has(origin);
}

wsRoutes.get("/ws/conversations/:id", async (c) => {
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") {
    throw new HttpError("invalid_input", "This address is for live updates. Open it from the app.", 426);
  }
  if (!originAllowed(c)) throw new HttpError("forbidden", "This connection must come from Big-Matrix Ops itself.", 403);
  const viewer = requireViewer(c);
  const { conv } = await requireAccess(c, viewer, c.req.param("id"));
  const headers = new Headers(c.req.raw.headers);
  // Set by the Worker only: the Durable Object trusts these, never the browser's own.
  headers.set("x-viewer-id", viewer.id);
  headers.set("x-conversation-id", conv.id);
  headers.set("x-origin", apiOrigin(c));
  headers.set("x-demo", isDemo(c.env) ? "1" : "0");
  const stub = c.env.CONVERSATIONS.get(c.env.CONVERSATIONS.idFromName(conv.id));
  return stub.fetch(new Request(c.req.url, { method: "GET", headers }));
});
