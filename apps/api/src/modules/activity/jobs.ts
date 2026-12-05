import { schema, type Db } from "@big-brain/db";
import { dhakaDayKey, formatDayKey } from "@big-brain/shared";
import { and, eq, gte, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { activityItems } from "../../common/activity";
import { kickDispatcher } from "../../common/notify";
import type { AppEnv, Env } from "../../env";
import { registerJob } from "../jobs/routes";
import { storageUsage, WARN_BYTES } from "../storage/service";
import { runDigests, isDailyHour } from "./digest";
import { dhakaMidnight } from "./service";

const DAY_MS = 86_400_000;

interface Added {
  items: BatchItem<"sqlite">[];
  events: number;
}

/** Once a day (18:00 Dhaka run): library documents expiring in exactly 30 days, one event each. */
async function libraryExpiring(db: Db, env: Env, now: number): Promise<Added> {
  const day = dhakaDayKey(now + 30 * DAY_MS);
  const docs = await db
    .select({ id: schema.libraryDocuments.id, title: schema.libraryDocuments.title })
    .from(schema.libraryDocuments)
    .where(and(eq(schema.libraryDocuments.expiresOn, day), isNull(schema.libraryDocuments.archivedAt)))
    .all();
  if (docs.length === 0) return { items: [], events: 0 };
  const today = await db
    .select({ link: schema.activityEvents.link })
    .from(schema.activityEvents)
    .where(and(eq(schema.activityEvents.event, "documents.library_expiring"), gte(schema.activityEvents.createdAt, dhakaMidnight(now))))
    .all();
  const done = new Set(today.map((t) => t.link));
  const items: BatchItem<"sqlite">[] = [];
  let events = 0;
  for (const doc of docs) {
    const link = `/documents/library/?doc=${doc.id}`;
    if (done.has(link)) continue;
    events += 1;
    items.push(...(await activityItems(db, env, { event: "documents.library_expiring", actorId: null, text: `The library document ${doc.title} expires on ${formatDayKey(day)}`, place: "Library", link, at: now })));
  }
  return { items, events };
}

/** At most once a day: confirmed files past 8 GB of the 10 GB limit. */
async function storageWarning(db: Db, env: Env, now: number): Promise<Added> {
  const usage = await storageUsage(db);
  if (usage.totalBytes <= WARN_BYTES) return { items: [], events: 0 };
  const already = await db
    .select({ id: schema.activityEvents.id })
    .from(schema.activityEvents)
    .where(and(eq(schema.activityEvents.event, "system.storage_warning"), gte(schema.activityEvents.createdAt, dhakaMidnight(now))))
    .get();
  if (already) return { items: [], events: 0 };
  const gb = (usage.totalBytes / 1024 ** 3).toFixed(1);
  return { items: await activityItems(db, env, { event: "system.storage_warning", actorId: null, text: `Stored files use ${gb} GB of the ${usage.limitBytes / 1024 ** 3} GB limit`, place: "Storage", link: "/settings/?tab=storage", at: now }), events: 1 };
}

export interface ActivityDigestOutput extends Record<string, number> {
  hourly: number;
  daily: number;
  emails: number;
  events: number;
}

/** Testable core of the hourly job: `now` is injected. */
export async function runActivityDigest(db: Db, env: Env, now: number): Promise<{ result: ActivityDigestOutput; wake: boolean }> {
  let events = 0;
  if (isDailyHour(now)) {
    const added = [await libraryExpiring(db, env, now), await storageWarning(db, env, now)];
    const items = added.flatMap((a) => a.items);
    events = added.reduce((n, a) => n + a.events, 0);
    for (let i = 0; i < items.length; i += 40) await db.batch(items.slice(i, i + 40) as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  }
  const digest = await runDigests(db, env.APP_URL, now);
  return { result: { hourly: digest.hourly, daily: digest.daily, emails: digest.emails, events }, wake: events > 0 || digest.emails > 0 };
}

/** Hourly (every hour at :00 UTC): digests, and once a day the expiring-document and storage checks. */
export async function activityDigestJob(c: Context<AppEnv>): Promise<Record<string, number>> {
  const { result, wake } = await runActivityDigest(c.var.db, c.env, Date.now());
  if (wake) kickDispatcher(c.env, c.executionCtx);
  return result;
}

registerJob("activity-digest", activityDigestJob);
