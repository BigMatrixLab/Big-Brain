import { DurableObject } from "cloudflare:workers";
import { createDb, schema } from "@big-brain/db";
import { and, asc, eq, inArray, isNull, lte } from "drizzle-orm";
import type { Env } from "../env";
import { renderEmailHtml } from "../lib/email-template";
import { sendPush, type PushTarget } from "../lib/web-push";

/*
 * Works through the outbox (docs/05-architecture, "Dispatcher"). Free Workers allow
 * 50 outgoing requests per invocation, so each run sends at most 40 and sets an
 * alarm to continue. Failed sends retry with backoff, then are marked failed.
 */

const CHUNK = 40;
const MAX_ATTEMPTS = 5;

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
    for (const row of due) {
      if (budget <= 0) break;
      try {
        if (row.channel === "email") {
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
   * Transactional email through Mailtrap (MAILTRAP_API_KEY) or Brevo (BREVO_API_KEY), Mailtrap first.
   * Without either key (local development) the email stays in the outbox for /api/dev/mail.
   */
  private async sendEmail(to: string, payload: { subject: string; text: string }): Promise<void> {
    const from = parseFrom(this.env.MAIL_FROM ?? "Big-Matrix Ops <no-reply@example.com>");
    // The callers write plain text; the branded layout (logo, button, code box) is made here, and the text stays as the plain part.
    const html = renderEmailHtml({ subject: payload.subject, text: payload.text, appUrl: this.env.APP_URL });
    if (this.env.MAILTRAP_API_KEY) {
      const res = await fetch("https://send.api.mailtrap.io/api/send", {
        method: "POST",
        headers: { authorization: `Bearer ${this.env.MAILTRAP_API_KEY}`, "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ from, to: [{ email: to }], subject: payload.subject, text: payload.text, html, category: "big-brain" }),
      });
      if (!res.ok) throw new Error(`Mailtrap answered ${res.status}`);
      return;
    }
    if (!this.env.BREVO_API_KEY) {
      console.log(`[mail] to=${to} subject=${payload.subject}`);
      return;
    }
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": this.env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sender: from, to: [{ email: to }], subject: payload.subject, textContent: payload.text, htmlContent: html }),
    });
    if (!res.ok) throw new Error(`Brevo answered ${res.status}`);
  }
}

function parseFrom(value: string): { name: string; email: string } {
  const match = /^(.*)<(.+)>$/.exec(value.trim());
  return match ? { name: match[1]!.trim() || "Big-Matrix Ops", email: match[2]!.trim() } : { name: "Big-Matrix Ops", email: value.trim() };
}
