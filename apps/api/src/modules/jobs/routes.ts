import { schema } from "@big-brain/db";
import { and, eq, gte, isNotNull, lt } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../env";
import { activityItems } from "../../common/activity";
import { notFound } from "../../common/errors";
import { kickDispatcher } from "../../common/notify";
import { safeEqual } from "../../lib/crypto";
import { cardDue, logbookReminder, meetingReminders } from "./tasks";

/*
 * Scheduled jobs, woken by apps/worker through a service binding (docs/05-architecture,
 * "Scheduled jobs"). Each job only finds work and queues it for the Dispatcher.
 */
export const routes = new Hono<AppEnv>();

export type Job = (c: Context<AppEnv>) => Promise<Record<string, number>>;

const jobs: Record<string, Job> = {
  "logbook-reminder": logbookReminder,
  "meeting-reminders": meetingReminders,
  "card-due": cardDue,
  /** Daily: remove expired sessions and push subscriptions marked gone more than 30 days ago. */
  housekeeping: async (c) => {
    const now = Date.now();
    const db = c.var.db;
    const sessions = await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, now)).run();
    const subs = await db
      .delete(schema.pushSubscriptions)
      .where(and(isNotNull(schema.pushSubscriptions.deletedAt), lt(schema.pushSubscriptions.deletedAt, now - 30 * 86_400_000)))
      .run();
    const outbox = await db
      .delete(schema.outbox)
      .where(and(isNotNull(schema.outbox.sentAt), lt(schema.outbox.sentAt, now - 30 * 86_400_000)))
      .run();
    const events = await db.delete(schema.activityEvents).where(lt(schema.activityEvents.createdAt, now - 60 * 86_400_000)).run();
    return { sessions: sessions.meta.changes ?? 0, pushSubscriptions: subs.meta.changes ?? 0, outbox: outbox.meta.changes ?? 0, activityEvents: events.meta.changes ?? 0 };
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
  const name = c.req.param("name");
  try {
    return c.json({ job: name, ...(await job(c)) });
  } catch (err) {
    await recordJobFailure(c, name);
    throw err;
  }
});

/** "A scheduled job failed" for Superadmins, at most once an hour per job. Never hides the original error. */
async function recordJobFailure(c: Context<AppEnv>, name: string): Promise<void> {
  try {
    const db = c.var.db;
    const now = Date.now();
    const text = `The scheduled job ${name} failed`;
    const recent = await db
      .select({ id: schema.activityEvents.id })
      .from(schema.activityEvents)
      .where(and(eq(schema.activityEvents.event, "system.job_failed"), eq(schema.activityEvents.text, text), gte(schema.activityEvents.createdAt, now - 3_600_000)))
      .get();
    if (recent) return;
    const items = await activityItems(db, c.env, { event: "system.job_failed", actorId: null, text, link: null, at: now });
    await db.batch(items as [(typeof items)[number], ...typeof items]);
    kickDispatcher(c.env, c.executionCtx);
  } catch (inner) {
    console.error(`could not record the failure of job ${name}`, inner);
  }
}
