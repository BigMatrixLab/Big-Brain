import type { MiddlewareHandler } from "hono";
import { createDb } from "@big-brain/db";
import { type AppEnv, isDev } from "../env";

/** Puts a Drizzle instance on every request (c.var.db). */
export const dbMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  c.set("db", createDb(c.env.DB));
  await next();
};

function allowedOrigins(env: AppEnv["Bindings"], own: string): Set<string> {
  const out = new Set([own]);
  try {
    out.add(new URL(env.APP_URL).origin);
  } catch {
    // APP_URL not set; only the request's own origin is allowed.
  }
  if (isDev(env) && env.DEV_WEB_ORIGIN) out.add(env.DEV_WEB_ORIGIN);
  return out;
}

const STATE_CHANGING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Same-origin by design (one domain for app and API). In development the Next
 * dev server on another port is allowed with credentials. State-changing
 * requests from any other origin are refused (docs/09-security, "Sessions").
 */
export const originGuard: MiddlewareHandler<AppEnv> = async (c, next) => {
  const origin = c.req.header("origin");
  const own = new URL(c.req.url).origin;
  const allowed = allowedOrigins(c.env, own);
  const ok = origin !== undefined && allowed.has(origin);

  if (c.req.method === "OPTIONS") {
    if (!ok) return c.body(null, 403);
    return c.body(null, 204, {
      "access-control-allow-origin": origin,
      "access-control-allow-credentials": "true",
      "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      "access-control-allow-headers": c.req.header("access-control-request-headers") ?? "content-type, accept",
      "access-control-max-age": "600",
      vary: "Origin",
    });
  }
  if (origin !== undefined && !ok && STATE_CHANGING.has(c.req.method)) {
    return c.json({ error: { code: "forbidden", message: "This request must come from Big-Matrix Ops itself.", details: {} } }, 403);
  }
  await next();
  // A WebSocket upgrade (101) needs no CORS headers, and its headers cannot be changed: setting them throws.
  if (ok && origin !== own && c.res.status !== 101) {
    c.res.headers.set("access-control-allow-origin", origin);
    c.res.headers.set("access-control-allow-credentials", "true");
    c.res.headers.append("vary", "Origin");
  }
};
