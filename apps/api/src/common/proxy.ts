import type { Context, MiddlewareHandler } from "hono";
import type { AppEnv, Env } from "../env";

// Decision 0019: the web app's account runs a proxy Worker that forwards /api/* and /ws/* here with a
// shared secret. With PROXY_SECRET set, a request without it is refused, so this Worker's own
// workers.dev address cannot be used to skip the proxy. Without PROXY_SECRET (one account, local
// development, tests) nothing changes.

export const PROXY_HEADER = "x-bb-proxy";
export const CLIENT_IP_HEADER = "x-bb-client-ip";

/** The cron Worker calls these through a service binding, never through the proxy. They check CRON_SECRET. */
const INTERNAL_PREFIX = "/api/internal/";

async function sameSecret(given: string, expected: string): Promise<boolean> {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  if (a.byteLength !== b.byteLength) return false;
  return crypto.subtle.timingSafeEqual(a, b);
}

/**
 * A request from the proxy arrives addressed to this Worker's workers.dev host. Readdress it to APP_URL's origin, so
 * every link the API builds from the request (signed file URLs, avatars, downloads) and every same-origin check uses
 * the address the visitor sees. Anything else is returned unchanged.
 */
export async function asSeenByVisitor(request: Request, env: Env): Promise<Request> {
  const given = request.headers.get(PROXY_HEADER);
  if (!env.PROXY_SECRET || !env.APP_URL || given === null || !(await sameSecret(given, env.PROXY_SECRET))) return request;
  const url = new URL(request.url);
  const visible = new URL(env.APP_URL);
  if (url.origin === visible.origin) return request;
  url.protocol = visible.protocol;
  url.host = visible.host;
  return new Request(url.toString(), request);
}

export const proxyGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  const expected = c.env.PROXY_SECRET;
  if (!expected) {
    c.set("proxied", false);
    return next();
  }
  const given = c.req.header(PROXY_HEADER);
  const ok = given !== undefined && (await sameSecret(given, expected));
  if (!ok && !new URL(c.req.url).pathname.startsWith(INTERNAL_PREFIX)) {
    return c.json({ error: { code: "forbidden", message: "Open Big-Matrix Ops from its own address.", details: {} } }, 403);
  }
  c.set("proxied", ok);
  return next();
};

/** The visitor's IP: the proxy's x-bb-client-ip when the request came through the proxy, otherwise Cloudflare's. */
export function clientIp(c: Context<AppEnv>): string | null {
  if (c.get("proxied")) return c.req.header(CLIENT_IP_HEADER) ?? null;
  return c.req.header("cf-connecting-ip") ?? null;
}
