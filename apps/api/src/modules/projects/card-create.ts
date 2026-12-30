import { schema, type Db } from "@big-brain/db";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { conflict, invalid } from "../../common/errors";
import { newId } from "../../lib/ids";
import { POSITION_STEP } from "./util";

/** Where a new card goes: a lane (list) on one of the project's boards. */
export interface CardTarget {
  boardId: string;
  listId: string;
  listName: string;
}

/**
 * The lane for a new card on a project's board: `listId` when given (it must be an open lane of this
 * project), else the first open lane of the project's first board. 1 query. The caller checks access.
 */
export async function cardTarget(db: Db, projectId: string, listId?: string): Promise<CardTarget> {
  const { boards, lists } = schema;
  const rows = await db
    .select({ boardId: boards.id, listId: lists.id, listName: lists.name })
    .from(lists)
    .innerJoin(boards, eq(boards.id, lists.boardId))
    .where(and(eq(boards.projectId, projectId), isNull(boards.archivedAt), isNull(lists.archivedAt), listId ? eq(lists.id, listId) : undefined))
    .orderBy(asc(boards.position), asc(lists.position))
    .limit(1)
    .all();
  const hit = rows[0];
  if (!hit) {
    if (listId) invalid("Choose a lane on this project's board.");
    conflict("This project has no lane to add a card to.");
  }
  return hit as CardTarget;
}

export interface NewCardInput {
  projectId: string;
  target: CardTarget;
  actorId: string;
  now: number;
  title: string;
  description?: string;
  /** Dhaka day, "YYYY-MM-DD". */
  dueOn?: string | null;
  /** Project members only: the caller checks. They also watch the card. */
  assigneeIds?: readonly string[];
  source?: { conversationId: string; messageId: string } | null;
}

/**
 * The statements that create one card: the insert (reference from the project's counter), the counter
 * bump, watchers, assignees and the "card_created" history row. Run them in one db.batch(), after any
 * earlier card's statements: each pair reads the counter the previous one left, so references stay
 * sequential and unique, even for several cards in one batch. The caller adds its own statements and
 * one project "last changed" stamp.
 */
export function newCardItems(db: Db, input: NewCardInput): { id: string; items: BatchItem<"sqlite">[] } {
  const { projectId, target, actorId, now } = input;
  const id = newId("crd", now);
  const assigneeIds = [...new Set(input.assigneeIds ?? [])];
  const watchers = [...new Set([actorId, ...assigneeIds])];
  const items: BatchItem<"sqlite">[] = [
    db.insert(schema.cards).select(sql`
      select ${id}, p.id, ${target.boardId}, ${target.listId}, p.key || '-' || p.next_card_number, p.next_card_number, ${input.title}, ${input.description ?? ""},
        coalesce((select max(position) from cards o where o.list_id = ${target.listId} and o.archived_at is null), 0) + ${POSITION_STEP},
        null, ${input.dueOn ?? null}, null, null, ${actorId}, ${now}, ${now}, null, null,
        ${input.source?.conversationId ?? null}, ${input.source?.messageId ?? null}, 'low'
      from projects p where p.id = ${projectId}`),
    db.update(schema.projects).set({ nextCardNumber: sql`${schema.projects.nextCardNumber} + 1` }).where(eq(schema.projects.id, projectId)),
    db.insert(schema.cardWatchers).values(watchers.map((userId) => ({ cardId: id, userId }))),
  ];
  if (assigneeIds.length) items.push(db.insert(schema.cardAssignees).values(assigneeIds.map((userId) => ({ cardId: id, userId, assignedBy: actorId }))));
  items.push(
    db.insert(schema.cardHistory).values({
      id: newId("his", now),
      projectId,
      cardId: id,
      actorId,
      kind: "card_created",
      summary: `added this card to ${target.listName}`,
      at: now,
    }),
  );
  return { id, items };
}

/** The project's "last changed" stamp, for the end of a batch that made cards. */
export function touchProject(db: Db, projectId: string, now: number): BatchItem<"sqlite"> {
  return db.update(schema.projects).set({ updatedAt: now }).where(eq(schema.projects.id, projectId));
}
