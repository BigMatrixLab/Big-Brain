import { schema } from "@big-brain/db";
import type { MeetingItemCardResult } from "@big-brain/types";
import { and, eq, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { activityItems } from "../../common/activity";
import { conflict, invalid, notFound } from "../../common/errors";
import { kickDispatcher } from "../../common/notify";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { assertEditable, cardRefs, cardTarget, newCardItems, projectAccess, projectMemberIds, touchProject } from "../projects/service";
import { runBatch } from "./persist";
import { ProjectResolver, visibleMeeting } from "./service";
import type { ActionRow, MeetingRec } from "./types";

/*
 * Action items to cards (docs/01-product/connected-plan.md, Phase 3). The meeting must have a project; the viewer must
 * see the meeting and be allowed to add cards to that project (a member, an Admin or a Superadmin). Everything for one
 * call, cards and the items' card ids, goes in one db.batch(): about 5 statements per card, 1 round trip.
 */

/**
 * At most this many cards from one "make cards from all" call (about 5 statements each, so the batch stays near
 * 40 statements, inside the free plan's 50 queries even if every statement counts). Pressing again makes the rest.
 */
export const MAX_BULK_CARDS = 8;
const TITLE_MAX = 200;

async function context(c: Context<AppEnv>, viewer: Viewer, id: string, nowMs: number) {
  const db = c.var.db;
  const { rec } = await visibleMeeting(db, viewer, id, nowMs, new ProjectResolver(db, viewer));
  if (!rec.projectId) invalid("This meeting has no project, so there is no board to add a card to.");
  const access = await projectAccess(db, viewer, rec.projectId);
  assertEditable(access);
  return { db, rec, projectId: rec.projectId };
}

/** What the card says: the item's words, its due date, and a link back to the meeting. */
function draftOf(rec: MeetingRec, row: ActionRow, memberIds: readonly string[]) {
  const cut = row.text.length > TITLE_MAX;
  const lines = [cut ? row.text : "", `From the meeting ${rec.title}`, `/meetings/view/?id=${encodeURIComponent(rec.id)}`].filter(Boolean);
  return {
    title: cut ? `${row.text.slice(0, TITLE_MAX - 3).trimEnd()}...` : row.text,
    description: lines.join("\n\n"),
    dueOn: row.dueOn,
    // Only a project member can be an assignee; anyone else is left off.
    assigneeIds: row.assigneeId && memberIds.includes(row.assigneeId) ? [row.assigneeId] : [],
  };
}

/** The statements that turn one item into a card, and the card's id. */
function itemToCard(c: Context<AppEnv>, input: { rec: MeetingRec; row: ActionRow; projectId: string; target: Awaited<ReturnType<typeof cardTarget>>; memberIds: string[]; actorId: string; nowMs: number }) {
  const { rec, row, projectId, target, memberIds, actorId, nowMs } = input;
  const db = c.var.db;
  const made = newCardItems(db, { projectId, target, actorId, now: nowMs, ...draftOf(rec, row, memberIds) });
  const link: BatchItem<"sqlite"> = db
    .update(schema.meetingActionItems)
    .set({ cardId: made.id, updatedAt: nowMs })
    .where(and(eq(schema.meetingActionItems.id, row.id), isNull(schema.meetingActionItems.cardId)));
  return { id: made.id, items: [...made.items, link] };
}

/** POST /meetings/:id/action-items/:itemId/card */
export async function makeCardFromItem(c: Context<AppEnv>, viewer: Viewer, id: string, itemId: string, listId: string | undefined, nowMs: number): Promise<MeetingItemCardResult> {
  const { db, rec, projectId } = await context(c, viewer, id, nowMs);
  const row = rec.actionItems.find((a) => a.id === itemId);
  if (!row || row.deletedAt !== null) notFound("That action item");
  if (row.cardId) {
    const card = (await cardRefs(db, [row.cardId])).get(row.cardId);
    conflict(card ? `This action item is already card ${card.reference}.` : "This action item already has a card.", card ? { cardId: card.id, reference: card.reference, projectId: card.projectId } : {});
  }
  const target = await cardTarget(db, projectId, listId);
  const memberIds = await projectMemberIds(db, projectId);
  const made = itemToCard(c, { rec, row, projectId, target, memberIds, actorId: viewer.id, nowMs });
  const activity = await activityItems(db, c.env, {
    event: "meetings.action_item_to_card",
    actorId: viewer.id,
    text: `turned the action item ${row.text.length > 80 ? `${row.text.slice(0, 77).trimEnd()}...` : row.text} into a card`,
    place: rec.title,
    link: `/meetings/view/?id=${encodeURIComponent(rec.id)}`,
    at: nowMs,
  });
  await runBatch(db, [...made.items, touchProject(db, projectId, nowMs), ...activity]);
  kickDispatcher(c.env, c.executionCtx);
  const card = (await cardRefs(db, [made.id])).get(made.id);
  return { itemId: row.id, cardId: made.id, reference: card?.reference ?? "", projectId };
}

/** POST /meetings/:id/action-items/cards: every open, not-yet-converted item, in list order. */
export async function makeCardsFromAllItems(c: Context<AppEnv>, viewer: Viewer, id: string, nowMs: number): Promise<MeetingItemCardResult[]> {
  const { db, rec, projectId } = await context(c, viewer, id, nowMs);
  const rows = rec.actionItems.filter((a) => a.deletedAt === null && a.cardId === null).slice(0, MAX_BULK_CARDS);
  if (rows.length === 0) return [];
  const target = await cardTarget(db, projectId);
  const memberIds = await projectMemberIds(db, projectId);
  // Each card's statements read the project's counter the previous card left, so the references run on in order.
  const made = rows.map((row) => ({ row, ...itemToCard(c, { rec, row, projectId, target, memberIds, actorId: viewer.id, nowMs }) }));
  const activity = await activityItems(db, c.env, {
    event: "meetings.action_item_to_card",
    actorId: viewer.id,
    text: made.length === 1 ? "turned 1 action item into a card" : `turned ${made.length} action items into cards`,
    place: rec.title,
    link: `/meetings/view/?id=${encodeURIComponent(rec.id)}`,
    at: nowMs,
  });
  await runBatch(db, [...made.flatMap((m) => m.items), touchProject(db, projectId, nowMs), ...activity]);
  kickDispatcher(c.env, c.executionCtx);
  const cards = await cardRefs(db, made.map((m) => m.id));
  return made.map((m) => ({ itemId: m.row.id, cardId: m.id, reference: cards.get(m.id)?.reference ?? "", projectId }));
}
