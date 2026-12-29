import { schema } from "@big-brain/db";
import { and, eq, isNotNull, lt, lte } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../env";
import { notFound } from "../../common/errors";
import { kickDispatcher } from "../../common/notify";
import { safeEqual } from "../../lib/crypto";
import { autoFillLogBook } from "../logbook/auto-fill";
import { cardDue, chatReminders, logbookReminder, meetingAlerts, meetingReminders, scheduledMessages } from "./tasks";

/*
 * Scheduled jobs, woken by apps/worker through a service binding (docs/05-architecture,
 * "Scheduled jobs"). Each job only finds work and queues it for the Dispatcher.
 */
export const routes = new Hono<AppEnv>();

export type Job = (c: Context<AppEnv>) => Promise<Record<string, number>>;

const jobs: Record<string, Job> = {
  "logbook-reminder": logbookReminder,
  /** Thursday 18:00 Dhaka: fill each person's Log Book week from their cards. */
  "logbook-autofill": async (c) => autoFillLogBook(c.var.db, Date.now()),
  "meeting-reminders": meetingReminders,
  "meeting-alerts": meetingAlerts,
  "card-due": cardDue,
  "chat-reminders": chatReminders,
  "scheduled-messages": scheduledMessages,
  /** Every 5 minutes: wake the Dispatcher when email or push is waiting, such as the first Superadmin invite or a retry. */
  outbox: async (c) => {
    const due = await c.var.db
      .select({ id: schema.outbox.id })
      .from(schema.outbox)
      .where(and(eq(schema.outbox.status, "pending"), lte(schema.outbox.nextAttemptAt, Date.now())))
      .limit(1)
      .get();
    if (due) kickDispatcher(c.env, c.executionCtx);
    return { woken: due ? 1 : 0 };
  },
  /** Daily: remove expired sessions, used passkey challenges and push subscriptions marked gone more than 30 days ago. */
  housekeeping: async (c) => {
    const now = Date.now();
    const db = c.var.db;
    const sessions = await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, now)).run();
    await db.delete(schema.passkeyChallenges).where(lt(schema.passkeyChallenges.expiresAt, now)).run();
    const subs = await db
      .delete(schema.pushSubscriptions)
      .where(and(isNotNull(schema.pushSubscriptions.deletedAt), lt(schema.pushSubscriptions.deletedAt, now - 30 * 86_400_000)))
      .run();
    const outbox = await db
      .delete(schema.outbox)
      .where(and(isNotNull(schema.outbox.sentAt), lt(schema.outbox.sentAt, now - 30 * 86_400_000)))
      .run();
    return { sessions: sessions.meta.changes ?? 0, pushSubscriptions: subs.meta.changes ?? 0, outbox: outbox.meta.changes ?? 0 };
  },
};

/** Registers a job implemented by a module (logbook-reminder, meeting-reminders, card-due). */
export function registerJob(name: string, run: Job): void {
  jobs[name] = run;
}

routes.post("/internal/jobs/:name", async (c) => {
  const secret = c.req.header("x-cron-secret") ?? "";
  if (!c.env.CRON_SECRET || !safeEqual(secret, c.env.CRON_SECRET)) notFound("That page");
  const job = jobs[c.req.param("name")];
  if (!job) notFound("That job");
  return c.json({ job: c.req.param("name"), ...(await job(c)) });
});
