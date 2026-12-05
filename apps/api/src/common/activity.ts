import { schema, type Db } from "@big-brain/db";
import { DEFAULT_ACTIVITY_EMAIL_MODE, INSTANT_EMAIL_CUTOFF, type ActivityEvent } from "@big-brain/shared";
import { and, eq, inArray, or } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Env } from "../env";
import { newId } from "../lib/ids";
import { instantEmail } from "../modules/activity/email";
import { emailsSentToday } from "../modules/activity/service";
import { outboxEmail } from "./notify";

/*
 * Superadmin activity email (feature-plan.md, Notifications). Every action in the app that the
 * plan's table lists records one activity event, in the same batch as the change:
 *
 *   const activity = await activityItems(db, c.env, {
 *     event: "projects.card_created", actorId: viewer.id,
 *     text: `created the card ${card.title}`, place: project.name, link: `/projects/board/?id=${project.id}&card=${card.id}`,
 *   });
 *   await db.batch([insertCard, ...activity]);
 *   kickDispatcher(c.env, c.executionCtx);
 *
 * Jobs pass `actorId: null`. Never put salaries, passwords, codes, file contents or chat
 * message text in `text`.
 */

export interface ActivityInput {
  event: ActivityEvent;
  /** The person who acted; null for scheduled jobs. Never emailed about their own action. */
  actorId: string | null;
  /** One plain sentence without the actor's name, starting with a verb in the past tense: "created the card Login page". */
  text: string;
  /** Where it happened, such as a project or channel name. */
  place?: string | null;
  /** App path for the email link, such as "/projects/view/?id=prj_scriptor". */
  link?: string | null;
  /** Defaults to now. */
  at?: number;
}

/**
 * Statements to add to the caller's batch: the activity_events row and the Instant emails.
 * Reads at most 3 queries (Superadmins and the actor, their modes for this event, today's email count).
 */
export async function activityItems(db: Db, env: Env, input: ActivityInput): Promise<BatchItem<"sqlite">[]> {
  const now = input.at ?? Date.now();
  const row = {
    id: newId("act", now),
    event: input.event,
    actorId: input.actorId,
    text: input.text.slice(0, 500),
    place: input.place ?? null,
    link: input.link ?? null,
    budgetDeferred: false,
    createdAt: now,
  };
  const people = await db
    .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, level: schema.users.permissionLevel, status: schema.users.status })
    .from(schema.users)
    .where(or(and(eq(schema.users.permissionLevel, "superadmin"), eq(schema.users.status, "active")), input.actorId ? eq(schema.users.id, input.actorId) : undefined))
    .all();
  const recipients = people.filter((p) => p.level === "superadmin" && p.status === "active" && p.id !== input.actorId);
  if (recipients.length === 0) return [db.insert(schema.activityEvents).values(row)];

  const prefs = await db
    .select({ userId: schema.activityEmailPrefs.userId, mode: schema.activityEmailPrefs.mode })
    .from(schema.activityEmailPrefs)
    .where(and(inArray(schema.activityEmailPrefs.userId, recipients.map((r) => r.id)), eq(schema.activityEmailPrefs.event, input.event)))
    .all();
  const modeOf = new Map(prefs.map((p) => [p.userId, p.mode]));
  const instant = recipients.filter((r) => (modeOf.get(r.id) ?? DEFAULT_ACTIVITY_EMAIL_MODE) === "instant");
  if (instant.length === 0) return [db.insert(schema.activityEvents).values(row)];

  const sentToday = await emailsSentToday(db, now);
  if (sentToday + instant.length >= INSTANT_EMAIL_CUTOFF) {
    return [db.insert(schema.activityEvents).values({ ...row, budgetDeferred: true })];
  }
  const actorName = input.actorId ? (people.find((p) => p.id === input.actorId)?.name ?? null) : null;
  const mail = instantEmail(row, actorName, env.APP_URL);
  return [db.insert(schema.activityEvents).values(row), ...instant.map((r) => outboxEmail(db, r.email, mail.subject, mail.text, now))];
}
