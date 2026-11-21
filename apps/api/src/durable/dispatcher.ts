import { DurableObject } from "cloudflare:workers";
import { createDb, schema } from "@big-brain/db";
import { and, asc, eq, inArray, isNull, lte } from "drizzle-orm";
import { isDev, type Env } from "../env";
import { sendPush, type PushTarget } from "../lib/web-push";
import { runCalendarJob } from "../modules/calendar/google/sync";

/*
 * Works through the outbox (docs/05-architecture, "Dispatcher"). Free Workers allow
 * 50 outgoing requests per invocation, so each run sends at most 40 and sets an
 * alarm to continue. Failed sends retry with backoff, then are marked failed.
 * Google Calendar jobs (modules/calendar/google/sync.ts) may stop part way and
 * continue on the next run.
 */

const CHUNK = 40;
const MAX_ATTEMPTS = 5;
/** Google Calendar jobs per run (each also reads about 10 rows from D1) and the Google calls one may make. */
const CALENDAR_JOBS_PER_RUN = 2;
const CALENDAR_CALLS_PER_JOB = 20;

export class Dispatcher extends DurableObject<Env> {
  override async fetch(): Promise<Response> {
    const current = await this.ctx.storage.getAlarm();
    if (current === null) await this.ctx.storage.setAlarm(Date.now());
    return new Response("ok");
  }

  override async alarm(): Promise<void> {
    const db = createDb(this.env.DB);
    const now = Date.now();
    const due = await db
      .select()
      .from(schema.outbox)
      .where(and(eq(schema.outbox.status, "pending"), lte(schema.outbox.nextAttemptAt, now)))
      .orderBy(asc(schema.outbox.createdAt))
      .limit(CHUNK)
      .all();

    let budget = CHUNK;
    let calendarJobs = 0;
    for (const row of due) {
      if (budget <= 0) break;
      try {
        if (row.channel === "calendar") {
          // Not enough budget left for this run: it stays pending for the next alarm.
          if (calendarJobs >= CALENDAR_JOBS_PER_RUN || budget < 5) continue;
          calendarJobs += 1;
          const result = await runCalendarJob(this.env, db, row, Math.min(budget, CALENDAR_CALLS_PER_JOB));
          budget -= result.used;
          if (!result.done) {
            await db.update(schema.outbox).set({ nextAttemptAt: Date.now() + 1000 }).where(eq(schema.outbox.id, row.id));
            continue;
          }
        } else if (row.channel === "email") {
          if (!mailAllowed(this.env.MAIL_ALLOWLIST, row.recipient)) {
            await db
              .update(schema.outbox)
              .set({ status: "skipped", lastError: "Not on MAIL_ALLOWLIST: this environment only emails listed addresses." })
              .where(eq(schema.outbox.id, row.id));
            continue;
          }
          budget -= 1;
          await this.sendEmail(row.recipient, row.payload as { subject: string; text: string });
        } else {
          const subs = await db
            .select()
            .from(schema.pushSubscriptions)
            .where(and(eq(schema.pushSubscriptions.userId, row.recipient), isNull(schema.pushSubscriptions.deletedAt)))
            .all();
          const gone: string[] = [];
          for (const sub of subs.slice(0, Math.max(0, budget))) {
            budget -= 1;
            const target: PushTarget = { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth };
            const status = await sendPush(this.env, target, row.payload as { title: string; body: string; url: string });
            if (status === 404 || status === 410) gone.push(sub.id);
          }
          if (gone.length) await db.update(schema.pushSubscriptions).set({ deletedAt: now }).where(inArray(schema.pushSubscriptions.id, gone));
        }
        await db.update(schema.outbox).set({ status: "sent", sentAt: Date.now(), attempts: row.attempts + 1 }).where(eq(schema.outbox.id, row.id));
      } catch (error) {
        const attempts = row.attempts + 1;
        await db
          .update(schema.outbox)
          .set({
            attempts,
            status: attempts >= MAX_ATTEMPTS ? "failed" : "pending",
            nextAttemptAt: Date.now() + 2 ** attempts * 30_000,
            lastError: error instanceof Error ? error.message.slice(0, 300) : "Send failed",
          })
          .where(eq(schema.outbox.id, row.id));
      }
    }

    const next = await db
      .select({ at: schema.outbox.nextAttemptAt })
      .from(schema.outbox)
      .where(eq(schema.outbox.status, "pending"))
      .orderBy(asc(schema.outbox.nextAttemptAt))
      .limit(1)
      .get();
    if (next) await this.ctx.storage.setAlarm(Math.max(Date.now() + 1000, next.at));
  }

  /**
   * Brevo transactional email. In development without a key the email only goes to
   * /api/dev/mail. In production a missing key is an error, so the row stays unsent
   * with a reason instead of being marked sent.
   */
  private async sendEmail(to: string, payload: { subject: string; text: string }): Promise<void> {
    if (!this.env.BREVO_API_KEY) {
      if (isDev(this.env)) {
        console.log(`[mail] to=${to} subject=${payload.subject}`);
        return;
      }
      throw new Error("BREVO_API_KEY is not set, so email cannot be sent. Run `wrangler secret put BREVO_API_KEY` in apps/api.");
    }
    const from = parseFrom(this.env.MAIL_FROM ?? "Big Brain <no-reply@example.com>");
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": this.env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: from, to: [{ email: to }], subject: payload.subject, textContent: payload.text }),
    });
    // Brevo explains rejections (unverified sender, bad key, no credits) in the body; keep it for lastError.
    if (!res.ok) throw new Error(`Brevo answered ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  }
}

/**
 * MAIL_ALLOWLIST (optional): comma-separated addresses or "@domain" entries. When set,
 * only matching recipients get email, so a preview with demo people never mails
 * made-up or real outside addresses. Unset or empty: everyone gets email.
 */
export function mailAllowed(allowlist: string | undefined, to: string): boolean {
  const entries = (allowlist ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (entries.length === 0) return true;
  const address = to.trim().toLowerCase();
  return entries.some((e) => (e.startsWith("@") ? address.endsWith(e) : address === e));
}

function parseFrom(value: string): { name: string; email: string } {
  const match = /^(.*)<(.+)>$/.exec(value.trim());
  return match ? { name: match[1]!.trim() || "Big Brain", email: match[2]!.trim() } : { name: "Big Brain", email: value.trim() };
}
