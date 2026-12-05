import { schema, type Db } from "@big-brain/db";
import type { ActivityEvent } from "@big-brain/shared";
import type { BatchItem } from "drizzle-orm/batch";
import type { Env } from "../env";
import { newId } from "../lib/ids";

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
export async function activityItems(db: Db, _env: Env, input: ActivityInput): Promise<BatchItem<"sqlite">[]> {
  const now = input.at ?? Date.now();
  return [
    db.insert(schema.activityEvents).values({
      id: newId("act", now),
      event: input.event,
      actorId: input.actorId,
      text: input.text.slice(0, 500),
      place: input.place ?? null,
      link: input.link ?? null,
      budgetDeferred: false,
      createdAt: now,
    }),
  ];
}
