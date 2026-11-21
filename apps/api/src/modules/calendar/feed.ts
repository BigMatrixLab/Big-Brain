import { schema, type Db } from "@big-brain/db";
import { buildCalendar } from "@big-brain/shared";
import { calendarFeedFile } from "@big-brain/validation";
import { and, eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { notFound, rateLimited } from "../../common/errors";
import type { AppEnv } from "../../env";
import { sha256Hex } from "../../lib/crypto";
import { collectItems, toIcsEvent } from "./items";
import { itemsOf, publicOrigin } from "./store";

/*
 * GET /api/v1/calendar/<secret>.ics: the calendar link. No session; the secret is the
 * bearer. Answers 404 for any unknown, reset or deactivated link, and reveals only that
 * person's items. Cached for 10 minutes. Per IP: 120 requests per 10 minutes.
 */
export const feedRoutes = new Hono<AppEnv>();

export const FEED_CACHE_SECONDS = 600;
const FEED_LIMIT = 120;
const FEED_WINDOW_MS = 10 * 60 * 1000;

/** Counts requests per IP in login_throttle ("calfeed:<ip>"); 429 past the limit. 2 queries. */
async function throttleFeed(c: Context<AppEnv>): Promise<void> {
  const db = c.var.db;
  const key = `calfeed:${c.req.header("cf-connecting-ip") ?? "unknown"}`;
  const now = Date.now();
  const row = await db.select().from(schema.loginThrottle).where(eq(schema.loginThrottle.key, key)).get();
  if (row?.lockedUntil && row.lockedUntil > now) {
    rateLimited("Too many calendar requests. Try again in a few minutes.", { retryAfterSeconds: Math.ceil((row.lockedUntil - now) / 1000) });
  }
  const fresh = !row || now - row.windowStartedAt > FEED_WINDOW_MS;
  const count = fresh ? 1 : row.failedCount + 1;
  const windowStartedAt = fresh ? now : row.windowStartedAt;
  const lockedUntil = count > FEED_LIMIT ? windowStartedAt + FEED_WINDOW_MS : null;
  const values = { failedCount: count, windowStartedAt, lockedUntil };
  await db.insert(schema.loginThrottle).values({ key, ...values }).onConflictDoUpdate({ target: schema.loginThrottle.key, set: values });
  if (lockedUntil) rateLimited("Too many calendar requests. Try again in a few minutes.", { retryAfterSeconds: Math.ceil((lockedUntil - now) / 1000) });
}

/** The person behind a feed secret, if the link is live and the account active. 1 query. */
async function feedOwner(db: Db, token: string) {
  const hash = await sha256Hex(token);
  return db
    .select({ s: schema.calendarSettings, id: schema.users.id, level: schema.users.permissionLevel, exempt: schema.roles.logbookExempt })
    .from(schema.calendarSettings)
    .innerJoin(schema.users, eq(schema.users.id, schema.calendarSettings.userId))
    .innerJoin(schema.roles, eq(schema.roles.id, schema.users.roleId))
    .where(and(eq(schema.calendarSettings.feedTokenHash, hash), eq(schema.users.status, "active")))
    .get();
}

/** caches.default in production (on workers.dev puts do nothing, which is fine). Development always rebuilds. */
function edgeCache(env: AppEnv["Bindings"]): Cache | null {
  if (env.ENVIRONMENT !== "production" || typeof caches === "undefined") return null;
  return (caches as unknown as { default: Cache }).default;
}

const FEED_HEADERS = {
  "content-type": "text/calendar; charset=utf-8",
  "content-disposition": 'inline; filename="big-brain.ics"',
  "cache-control": `private, max-age=${FEED_CACHE_SECONDS}`,
  "x-robots-tag": "noindex",
};

feedRoutes.get("/v1/calendar/:file", async (c) => {
  await throttleFeed(c);
  const file = calendarFeedFile.safeParse(c.req.param("file"));
  if (!file.success) notFound("That calendar link");
  const db = c.var.db;
  const owner = await feedOwner(db, file.data.slice(0, -4));
  if (!owner) notFound("That calendar link");

  // The key changes when the link is reset or a switch changes, so old copies are never served.
  const cacheKey = new Request(`https://calendar-cache.internal/${owner.id}/${owner.s.feedCreatedAt}/${owner.s.updatedAt}.ics`);
  const cache = edgeCache(c.env);
  const hit = await cache?.match(cacheKey).catch(() => undefined);
  if (hit) return new Response(hit.body, { headers: FEED_HEADERS });

  const now = Date.now();
  const origin = publicOrigin(c.env, new URL(c.req.url).origin);
  const items = await collectItems(db, origin, { id: owner.id, level: owner.level, logbookExempt: owner.exempt }, itemsOf(owner.s), now);
  const body = buildCalendar(items.map(toIcsEvent), { now, name: "Big Brain", refreshMinutes: 60 });
  // The edge copy is keyed by an internal URL nobody can request, so it may be "public" there.
  const stored = new Response(body, { headers: { ...FEED_HEADERS, "cache-control": `public, max-age=${FEED_CACHE_SECONDS}` } });
  if (cache) c.executionCtx.waitUntil(cache.put(cacheKey, stored).catch(() => undefined));
  const response = new Response(body, { headers: FEED_HEADERS });
  if (!owner.s.feedLastFetchedAt || now - owner.s.feedLastFetchedAt > FEED_CACHE_SECONDS * 1000) {
    c.executionCtx.waitUntil(db.update(schema.calendarSettings).set({ feedLastFetchedAt: now }).where(eq(schema.calendarSettings.userId, owner.id)).run());
  }
  return response;
});
