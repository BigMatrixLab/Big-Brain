import { schema, type Db } from "@big-brain/db";
import { and, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Env } from "../../../env";
import { decryptString, sha256Hex } from "../../../lib/crypto";
import { collectItems } from "../items";
import { googleConfigured, itemsOf, loadConnection, loadSettingsRow, publicOrigin } from "../store";
import { GoogleAuthError, GoogleCalendar, googleEventBody, googleEventId, refreshAccessToken, revokeToken } from "./client";

/*
 * Runs one calendar job from the outbox inside the Dispatcher. A job stops when it has
 * used its share of the 50-subrequest budget and says "not done", so the Dispatcher runs
 * it again on its next alarm; progress is kept in calendar_google_events between runs.
 *
 *   sync        bring one person's Google calendar in line with Big Brain
 *   full        the nightly repair: also rewrite events not written since the job was queued
 *   disconnect  delete every tagged event, revoke the token, forget the connection
 */

export type CalendarJobOp = "sync" | "full" | "disconnect";
export type OutboxRow = typeof schema.outbox.$inferSelect;
export interface JobResult {
  used: number;
  done: boolean;
}

async function markNeedsReconnect(db: Db, userId: string, message: string): Promise<void> {
  await db
    .update(schema.calendarConnections)
    .set({ status: "needs_reconnect", lastError: message.slice(0, 200), updatedAt: Date.now() })
    .where(and(eq(schema.calendarConnections.userId, userId), eq(schema.calendarConnections.status, "connected")));
}

async function finishDisconnect(db: Db, userId: string, note: string | null): Promise<void> {
  const now = Date.now();
  await db.batch([
    db
      .update(schema.calendarConnections)
      .set({ status: "disconnected", refreshTokenEnc: null, googleEmail: null, disconnectedAt: now, lastError: note, updatedAt: now })
      .where(eq(schema.calendarConnections.userId, userId)),
    db.delete(schema.calendarGoogleEvents).where(eq(schema.calendarGoogleEvents.userId, userId)),
  ]);
}

export async function runCalendarJob(env: Env, db: Db, job: OutboxRow, budget: number): Promise<JobResult> {
  const op = ((job.payload as { op?: CalendarJobOp }).op ?? "sync") as CalendarJobOp;
  const conn = await loadConnection(db, job.recipient);
  if (!conn || conn.status === "disconnected") return { used: 0, done: true };
  if (op === "disconnect") return disconnect(env, db, job.recipient, conn.refreshTokenEnc, budget);
  if (conn.status !== "connected" || !googleConfigured(env) || !conn.refreshTokenEnc) return { used: 0, done: true };

  let used = 1;
  let calendar: GoogleCalendar;
  try {
    calendar = new GoogleCalendar(await refreshAccessToken(env, await decryptString(env.CALENDAR_TOKEN_KEY ?? "", conn.refreshTokenEnc)));
  } catch (error) {
    if (error instanceof GoogleAuthError) {
      await markNeedsReconnect(db, job.recipient, error.message);
      return { used, done: true };
    }
    throw error;
  }
  if (!conn.googleEmail) {
    used += 1;
    const email = await calendar.calendarName();
    if (email) await db.update(schema.calendarConnections).set({ googleEmail: email.slice(0, 200) }).where(eq(schema.calendarConnections.userId, job.recipient));
  }

  const person = await db
    .select({ id: schema.users.id, level: schema.users.permissionLevel, status: schema.users.status, exempt: schema.roles.logbookExempt })
    .from(schema.users)
    .innerJoin(schema.roles, eq(schema.roles.id, schema.users.roleId))
    .where(eq(schema.users.id, job.recipient))
    .get();
  if (!person || person.status !== "active") return { used, done: true };

  const items = await collectItems(db, publicOrigin(env, "https://big-brain.invalid"), { id: person.id, level: person.level, logbookExempt: person.exempt }, itemsOf(await loadSettingsRow(db, person.id)), Date.now());
  const existing = new Map(
    (await db.select().from(schema.calendarGoogleEvents).where(eq(schema.calendarGoogleEvents.userId, person.id)).all()).map((r) => [r.itemId, r]),
  );
  const wanted = items.filter((i) => !i.cancelled);
  const wantedIds = new Set(wanted.map((i) => i.id));
  const writes: BatchItem<"sqlite">[] = [];
  let finished = false;
  try {
    for (const item of wanted) {
      if (used >= budget) break;
      const eventId = existing.get(item.id)?.googleEventId ?? (await googleEventId(person.id, item.id));
      const body = googleEventBody(item, eventId);
      const hash = await sha256Hex(JSON.stringify(body));
      const row = existing.get(item.id);
      const stale = op === "full" && row !== undefined && row.syncedAt < job.createdAt;
      if (row && row.hash === hash && !stale) continue;
      used += 1;
      if (row) {
        if ((await calendar.patch(eventId, body)) === "gone") {
          used += 1;
          await calendar.insert(body);
        }
      } else if ((await calendar.insert(body)) === "exists") {
        used += 1;
        await calendar.patch(eventId, body);
      }
      const values = { userId: person.id, itemId: item.id, googleEventId: eventId, hash, syncedAt: Date.now() };
      writes.push(
        db
          .insert(schema.calendarGoogleEvents)
          .values(values)
          .onConflictDoUpdate({ target: [schema.calendarGoogleEvents.userId, schema.calendarGoogleEvents.itemId], set: { hash, googleEventId: eventId, syncedAt: values.syncedAt } }),
      );
    }
    for (const row of existing.values()) {
      if (wantedIds.has(row.itemId)) continue;
      if (used >= budget) break;
      used += 1;
      await calendar.remove(row.googleEventId);
      writes.push(db.delete(schema.calendarGoogleEvents).where(and(eq(schema.calendarGoogleEvents.userId, person.id), eq(schema.calendarGoogleEvents.itemId, row.itemId))));
    }
    finished = used < budget;
  } finally {
    // Keep what reached Google even if a later call failed, so a retry does not redo it.
    if (finished) {
      writes.push(db.update(schema.calendarConnections).set({ lastSyncedAt: Date.now(), lastError: null, updatedAt: Date.now() }).where(eq(schema.calendarConnections.userId, person.id)));
    }
    const [first, ...rest] = writes;
    if (first) await db.batch([first, ...rest]);
  }
  return { used, done: finished };
}

/** Deletes every event carrying the Big Brain tag, page by page, then revokes the token. */
async function disconnect(env: Env, db: Db, userId: string, tokenEnc: string | null, budget: number): Promise<JobResult> {
  if (!tokenEnc || !googleConfigured(env)) {
    await finishDisconnect(db, userId, tokenEnc ? "Google sync is turned off here, so Big Brain could not remove its events from Google." : null);
    return { used: 0, done: true };
  }
  let used = 1;
  let refreshToken: string;
  let calendar: GoogleCalendar;
  try {
    refreshToken = await decryptString(env.CALENDAR_TOKEN_KEY ?? "", tokenEnc);
    calendar = new GoogleCalendar(await refreshAccessToken(env, refreshToken));
  } catch (error) {
    if (error instanceof GoogleAuthError) {
      // Access already ended: nothing more Big Brain can remove. Forget the connection.
      await finishDisconnect(db, userId, "Google access had already ended, so Big Brain could not remove its events. Delete them in Google Calendar.");
      return { used, done: true };
    }
    throw error;
  }
  used += 1;
  const page = await calendar.listTagged();
  const ours = page.items.filter((e) => e.bigBrainId !== null);
  for (const event of ours) {
    if (used >= budget) return { used, done: false };
    used += 1;
    await calendar.remove(event.id);
  }
  if (page.nextPageToken) return { used, done: false };
  used += 1;
  await revokeToken(refreshToken).catch(() => undefined);
  await finishDisconnect(db, userId, null);
  return { used, done: true };
}
