import { schema, type Db } from "@big-brain/db";
import { and, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { kickDispatcher } from "../../common/notify";
import type { AppEnv, Env } from "../../env";
import { newId } from "../../lib/ids";
import { cardCalendarAudience } from "../projects/service";
import type { CalendarJobOp } from "./google/sync";
import { googleConfigured, loadConnection } from "./store";

/*
 * Exported services of the calendar module. Other modules call these after a change
 * that may move something in someone's calendar. Request handlers only queue: the
 * Dispatcher talks to Google. With direct sync off, every call returns at once.
 */

/** D1 allows 100 bound parameters per query. */
const CHUNK = 80;

function chunks<T>(list: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += CHUNK) out.push(list.slice(i, i + CHUNK));
  return out;
}

/**
 * Queues one Google sync job for each of these people who has Google connected and no
 * job waiting already. Returns how many were queued. 2 queries per 80 people.
 */
export async function queueCalendarJobs(env: Env, db: Db, userIds: readonly string[], op: CalendarJobOp = "sync"): Promise<number> {
  if (!googleConfigured(env)) return 0;
  const ids = [...new Set(userIds.filter(Boolean))];
  const now = Date.now();
  let queued = 0;
  for (const part of chunks(ids)) {
    const connected = (
      await db
        .select({ userId: schema.calendarConnections.userId })
        .from(schema.calendarConnections)
        .where(and(inArray(schema.calendarConnections.userId, part), eq(schema.calendarConnections.status, "connected")))
        .all()
    ).map((r) => r.userId);
    if (connected.length === 0) continue;
    const waiting = new Set(
      (
        await db
          .select({ recipient: schema.outbox.recipient })
          .from(schema.outbox)
          .where(and(eq(schema.outbox.channel, "calendar"), eq(schema.outbox.status, "pending"), inArray(schema.outbox.recipient, connected)))
          .all()
      ).map((r) => r.recipient),
    );
    const rows = connected
      .filter((id) => !waiting.has(id))
      .map((userId) => ({ id: newId("out", now), channel: "calendar" as const, recipient: userId, payload: { op }, status: "pending" as const, nextAttemptAt: now, createdAt: now }));
    if (rows.length === 0) continue;
    await db.insert(schema.outbox).values(rows);
    queued += rows.length;
  }
  return queued;
}

/** After a meeting or card change: queue sync for these people and wake the Dispatcher. */
export async function queueCalendarSync(c: Context<AppEnv>, userIds: readonly string[]): Promise<void> {
  if (!googleConfigured(c.env)) return;
  if ((await queueCalendarJobs(c.env, c.var.db, userIds)) > 0) kickDispatcher(c.env, c.executionCtx);
}

/** After a card's due date, title, assignees, lane or archive state changed. `extra`: people just unassigned. */
export async function queueCardCalendarSync(c: Context<AppEnv>, card: { id: string; projectId: string }, extra: readonly string[] = []): Promise<void> {
  if (!googleConfigured(c.env)) return;
  await queueCalendarSync(c, [...(await cardCalendarAudience(c.var.db, card.id, card.projectId)), ...extra]);
}

/**
 * Batch items for deactivating an account: the calendar link stops working and a
 * connected Google calendar is disconnected (its Big Brain events removed). 1 query.
 * Call kickDispatcher after the batch when `queued` is true.
 */
export async function calendarDeactivationItems(db: Db, userId: string): Promise<{ items: BatchItem<"sqlite">[]; queued: boolean }> {
  const now = Date.now();
  const items: BatchItem<"sqlite">[] = [
    db.update(schema.calendarSettings).set({ feedTokenHash: null, feedCreatedAt: null, feedLastFetchedAt: null, updatedAt: now }).where(eq(schema.calendarSettings.userId, userId)),
  ];
  const conn = await loadConnection(db, userId);
  const live = conn && (conn.status === "connected" || conn.status === "needs_reconnect");
  if (live) {
    items.push(db.update(schema.calendarConnections).set({ status: "disconnecting", updatedAt: now }).where(eq(schema.calendarConnections.userId, userId)));
    items.push(disconnectJob(db, userId, now));
  }
  return { items, queued: Boolean(live) };
}

export function disconnectJob(db: Db, userId: string, now = Date.now()) {
  return db.insert(schema.outbox).values({ id: newId("out", now), channel: "calendar", recipient: userId, payload: { op: "disconnect" }, status: "pending", nextAttemptAt: now, createdAt: now });
}

/** Nightly (cron): a full re-sync for everyone connected, to repair drift. The Dispatcher spreads the work. */
export async function calendarResync(c: Context<AppEnv>): Promise<Record<string, number>> {
  if (!googleConfigured(c.env)) return { queued: 0 };
  const ids = (
    await c.var.db.select({ userId: schema.calendarConnections.userId }).from(schema.calendarConnections).where(eq(schema.calendarConnections.status, "connected")).all()
  ).map((r) => r.userId);
  const queued = await queueCalendarJobs(c.env, c.var.db, ids, "full");
  if (queued > 0) kickDispatcher(c.env, c.executionCtx);
  return { queued };
}
