import { schema, type Db } from "@big-brain/db";
import type { NotificationChannel, NotificationKind, NotificationPrefEvent } from "@big-brain/types";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Env } from "../env";
import { newId } from "../lib/ids";

/*
 * Notifications (feature plan, "Notifications"): in-app rows plus email and push
 * queued in the outbox for the Dispatcher Durable Object. Requests never wait on
 * Brevo or push services.
 *
 *   const items = await notifyItems(db, env, { ... });
 *   await db.batch([change, ...items]);
 *   kickDispatcher(env, c.executionCtx);
 */

type CellDefault = "on" | "off" | "always" | "unavailable";

/** Default for each event and channel. Shared with the preferences endpoint so both agree. */
export const NOTIFICATION_DEFAULTS: Record<NotificationPrefEvent, Record<NotificationChannel, CellDefault>> = {
  messages: { inApp: "on", email: "unavailable", push: "on" },
  meeting_changes: { inApp: "on", email: "on", push: "on" },
  meeting_soon: { inApp: "unavailable", email: "unavailable", push: "on" },
  cards: { inApp: "on", email: "unavailable", push: "on" },
  logbook_missing: { inApp: "always", email: "on", push: "unavailable" },
  expense_submitted: { inApp: "on", email: "unavailable", push: "on" },
  expense_decided: { inApp: "on", email: "on", push: "on" },
  fund_deadlines: { inApp: "on", email: "on", push: "on" },
  leave: { inApp: "on", email: "on", push: "on" },
  document_issued: { inApp: "on", email: "on", push: "unavailable" },
  document_expiry: { inApp: "on", email: "on", push: "on" },
  password_reset_requested: { inApp: "on", email: "unavailable", push: "on" },
  new_device_sign_in: { inApp: "unavailable", email: "always", push: "unavailable" },
};

/** Which preference row governs each in-app notification kind. */
export const KIND_TO_EVENT: Record<NotificationKind, NotificationPrefEvent | null> = {
  card_assigned: "cards",
  card_due: "cards",
  relief_requested: "cards",
  relief_answered: "cards",
  mention: "messages",
  comment: "cards",
  direct_message: "messages",
  thread_reply: "messages",
  channel_message: "messages",
  urgent_message: "messages",
  chat_reminder: null,
  meeting_invite: "meeting_changes",
  meeting_changed: "meeting_changes",
  meeting_soon: "meeting_soon",
  meeting_started: "meeting_soon",
  logbook_missing: "logbook_missing",
  expense_submitted: "expense_submitted",
  expense_approved: "expense_decided",
  expense_rejected: "expense_decided",
  expense_paid: "expense_decided",
  fund_deadline: "fund_deadlines",
  fund_call_assigned: null,
  leave_requested: "leave",
  leave_decided: "leave",
  leave_cancelled: "leave",
  document_issued: "document_issued",
  // A request for a letter (to Admins and Superadmins), and a declined one (to the person): always sent.
  document_requested: null,
  document_request_declined: null,
  document_expiring: "document_expiry",
  storage_warning: null,
  // Asking to delete a confidential file, and the answer, are always sent: they are not something to switch off.
  document_deletion_requested: null,
  document_deletion_decided: null,
  // Someone shared their document explorer with you (in the app only).
  explorer_shared: null,
  role_changed: null,
  password_reset_requested: "password_reset_requested",
  two_factor_reminder: null,
};

export interface NotifyInput {
  recipientIds: readonly string[];
  kind: NotificationKind;
  /** Event whose preferences apply. Defaults from `kind`. */
  event?: NotificationPrefEvent | null;
  /** "Nadia Karim mentioned you in #lab-general". */
  title: string;
  body?: string;
  /** App path, such as "/chat/?c=ch_scriptor". */
  link: string | null;
  actorId?: string;
  /** Plain-text email. Omit to send no email. */
  email?: { subject: string; text: string };
  /** Omit to send no push. Title and body default to the notification's. */
  push?: { title?: string; body?: string; reply?: { conversationId: string; replies: string[] } } | true;
  /** Never notify the actor about their own action (default true). */
  skipActor?: boolean;
  /** Show it in the bell for everyone, even where the event has no in-app setting. Push still follows each person's setting. */
  inAppAlways?: boolean;
}

function enabled(def: CellDefault, stored: boolean | undefined): boolean {
  if (def === "always") return true;
  if (def === "unavailable") return false;
  return stored ?? def === "on";
}

/**
 * Statements to add to a batch: notification rows and outbox rows, filtered by
 * each recipient's preferences. Reads preferences and emails (2 queries).
 */
export async function notifyItems(db: Db, env: Env, input: NotifyInput): Promise<BatchItem<"sqlite">[]> {
  const skipActor = input.skipActor ?? true;
  const ids = [...new Set(input.recipientIds)].filter((id) => !(skipActor && id === input.actorId));
  if (ids.length === 0) return [];
  const event = input.event === undefined ? KIND_TO_EVENT[input.kind] : input.event;
  const prefs = event
    ? await db
        .select()
        .from(schema.notificationPreferences)
        .where(and(inArray(schema.notificationPreferences.userId, ids), eq(schema.notificationPreferences.event, event)))
        .all()
    : [];
  const people = input.email
    ? await db.select({ id: schema.users.id, email: schema.users.email, status: schema.users.status }).from(schema.users).where(inArray(schema.users.id, ids)).all()
    : [];
  const emailOf = new Map(people.filter((p) => p.status === "active").map((p) => [p.id, p.email]));
  const stored = (userId: string, channel: NotificationChannel) => prefs.find((p) => p.userId === userId && p.channel === channel)?.enabled;
  const defaults = event ? NOTIFICATION_DEFAULTS[event] : { inApp: "on", email: "on", push: "on" } as const;

  const now = Date.now();
  const items: BatchItem<"sqlite">[] = [];
  const pushPayload =
    input.push === undefined
      ? null
      : {
          title: (input.push !== true && input.push.title) || input.title,
          body: (input.push !== true && input.push.body) || input.body || "",
          url: input.link ?? "/",
          ...(input.push !== true && input.push.reply ? { reply: input.push.reply } : {}),
        };
  for (const userId of ids) {
    if (input.inAppAlways || enabled(defaults.inApp, stored(userId, "inApp"))) {
      items.push(
        db.insert(schema.notifications).values({
          id: newId("ntf", now),
          userId,
          kind: input.kind,
          payload: { title: input.title, ...(input.body ? { body: input.body } : {}), link: input.link, ...(input.actorId ? { actorId: input.actorId } : {}) },
          readAt: null,
          createdAt: now,
        }),
      );
    }
    const address = emailOf.get(userId);
    if (input.email && address && enabled(defaults.email, stored(userId, "email"))) {
      items.push(outboxEmail(db, address, input.email.subject, input.email.text, now));
    }
    if (pushPayload && enabled(defaults.push, stored(userId, "push"))) {
      items.push(
        db.insert(schema.outbox).values({
          id: newId("out", now),
          channel: "push",
          recipient: userId,
          payload: pushPayload,
          status: "pending",
          nextAttemptAt: now,
          createdAt: now,
        }),
      );
    }
  }
  return items;
}

/** Marks a person's unread notifications about one place read: those with exactly this link, or this link and more after it. */
export function noticesReadItem(db: Db, userId: string, link: string, now = Date.now()) {
  const n = schema.notifications;
  const at = sql`json_extract(${n.payload}, '$.link')`;
  return db
    .update(n)
    .set({ readAt: now })
    .where(and(eq(n.userId, userId), isNull(n.readAt), sql`(${at} = ${link} or substr(${at}, 1, ${link.length + 1}) = ${`${link}&`})`));
}

/** A single email in the outbox (invites, resets, codes): not subject to preferences. */
export function outboxEmail(db: Db, to: string, subject: string, text: string, now = Date.now()) {
  return db.insert(schema.outbox).values({
    id: newId("out", now),
    channel: "email",
    recipient: to,
    payload: { subject, text },
    status: "pending",
    nextAttemptAt: now,
    createdAt: now,
  });
}

/** Wakes the Dispatcher to work through the outbox. Call after the batch commits. */
export function kickDispatcher(env: Env, ctx: { waitUntil(p: Promise<unknown>): void }): void {
  const stub = env.DISPATCHER.get(env.DISPATCHER.idFromName("main"));
  ctx.waitUntil(stub.fetch("https://dispatcher/run", { method: "POST" }).catch(() => undefined));
}
