import { laneFinished } from "./finished";
import { schema, type Db } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import type { ActivityEvent, ActivityKind, Board, CardDetail, CardLabel, CardSummary, EntityId, Lane, PersonRef, Project, ProjectMember, ProjectPermissions, ProjectRole } from "@big-brain/types";
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { isAdmin } from "../../common/permissions";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import type { Viewer } from "../../common/session";
import { projectConversationId } from "../chat/service";
import { sourceOf } from "./card-source";
import { projectExtras } from "./hub-extras";
import { reliefView } from "./relief";
import type { ProjectAccess } from "./service";
import { iso, mentionsIn, scopeToIds } from "./util";

type ProjectRow = typeof schema.projects.$inferSelect;
type CardRow = typeof schema.cards.$inferSelect;

export function permissionsFor(project: Pick<ProjectRow, "status">, viewer: Viewer, role: ProjectRole | null): ProjectPermissions {
  const admin = isAdmin(viewer);
  return { canEdit: project.status === "active", canManage: admin || role === "lead" || role === "overseer" };
}

// ---------- Projects ----------

/** Active members of several projects, in the order they were added, with their people refs. */
export async function loadMembers(db: Db, origin: string, projectIds: readonly string[]): Promise<{ byProject: Map<string, ProjectMember[]>; refs: Map<string, PersonRef> }> {
  const byProject = new Map<string, ProjectMember[]>();
  if (projectIds.length === 0) return { byProject, refs: new Map() };
  const rows = await db
    .select()
    .from(schema.projectMembers)
    .where(and(inArray(schema.projectMembers.projectId, [...projectIds]), isNull(schema.projectMembers.removedAt)))
    .orderBy(asc(schema.projectMembers.addedAt), sql`${schema.projectMembers}.rowid`)
    .all();
  const refs = await loadPersonRefs(db, origin, rows.map((r) => r.userId));
  for (const r of rows) {
    const list = byProject.get(r.projectId) ?? [];
    list.push({ person: refOrPlaceholder(refs, r.userId), projectRole: r.projectRole, addedAt: new Date(r.addedAt).toISOString() });
    byProject.set(r.projectId, list);
  }
  return { byProject, refs };
}

/** Full Project records for the viewer (4 queries however many projects). */
export async function projectViews(db: Db, origin: string, viewer: Viewer, rows: ProjectRow[]): Promise<Project[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const today = dhakaDayKey(Date.now());
  const [{ byProject }, boards, counts, extras] = await Promise.all([
    loadMembers(db, origin, ids),
    db.select().from(schema.boards).where(and(inArray(schema.boards.projectId, ids), isNull(schema.boards.archivedAt))).orderBy(asc(schema.boards.position)).all(),
    db
      .select({
        projectId: schema.cards.projectId,
        boardId: schema.cards.boardId,
        done: laneFinished,
        n: sql<number>`count(*)`,
        overdue: sql<number>`coalesce(sum(case when ${schema.cards.dueOn} is not null and ${schema.cards.dueOn} < ${today} then 1 else 0 end), 0)`,
      })
      .from(schema.cards)
      .innerJoin(schema.lists, eq(schema.lists.id, schema.cards.listId))
      .where(and(inArray(schema.cards.projectId, ids), isNull(schema.cards.archivedAt)))
      .groupBy(schema.cards.projectId, schema.cards.boardId, laneFinished)
      .all(),
    projectExtras(db, viewer, ids),
  ]);
  return rows.map((p) => {
    const members = byProject.get(p.id) ?? [];
    const mine = members.find((m) => m.person.id === viewer.id)?.projectRole ?? null;
    const own = counts.filter((c) => c.projectId === p.id);
    const unfinished = own.filter((c) => !c.done);
    return {
      id: p.id,
      name: p.name,
      key: p.key,
      description: p.description,
      entityIds: scopeToIds(p.entityScope) as EntityId[],
      status: p.status,
      members,
      boards: boards
        .filter((b) => b.projectId === p.id)
        .map((b) => ({ id: b.id, projectId: p.id, name: b.name, cardCount: own.filter((c) => c.boardId === b.id).reduce((a, c) => a + Number(c.n), 0) })),
      chat: { channelId: projectConversationId(p.id), recentMessageCount: 0, lastMessageAt: null },
      voiceChannelId: extras.get(p.id)?.voiceChannelId ?? null,
      origin: extras.get(p.id)?.origin ?? null,
      openCardCount: unfinished.reduce((a, c) => a + Number(c.n), 0),
      overdueCardCount: unfinished.reduce((a, c) => a + Number(c.overdue), 0),
      createdAt: new Date(p.createdAt).toISOString(),
      updatedAt: new Date(p.updatedAt).toISOString(),
      archivedAt: iso(p.archivedAt),
      myRole: mine,
      permissions: permissionsFor(p, viewer, mine),
    };
  });
}

export async function projectView(db: Db, origin: string, viewer: Viewer, projectId: string): Promise<Project> {
  const row = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId)).get();
  const [view] = await projectViews(db, origin, viewer, row ? [row] : []);
  if (!view) throw new Error("project vanished");
  return view;
}

// ---------- Lanes and board ----------

export function laneView(l: typeof schema.lists.$inferSelect): Lane {
  return { id: l.id, boardId: l.boardId, name: l.name, wipLimit: l.wipLimit, done: l.isDone };
}

export async function boardLanes(db: Db, boardId: string): Promise<(typeof schema.lists.$inferSelect)[]> {
  return db.select().from(schema.lists).where(and(eq(schema.lists.boardId, boardId), isNull(schema.lists.archivedAt))).orderBy(asc(schema.lists.position)).all();
}

export async function boardLabels(db: Db, boardId: string): Promise<CardLabel[]> {
  const rows = await db.select().from(schema.labels).where(eq(schema.labels.boardId, boardId)).orderBy(sql`${schema.labels}.rowid`).all();
  return rows.map((l) => ({ id: l.id, name: l.name, color: l.colorHex }));
}

/**
 * Where a card sits in its lane (0 for the first), by position then id, the order `cardSummaries` returns.
 * One correlated sub-select, so paging a lane needs no extra round trip.
 */
const laneRank = sql`(select count(*) from cards o where o.list_id = ${schema.cards.listId} and o.archived_at is null and (o.position < ${schema.cards.position} or (o.position = ${schema.cards.position} and o.id < ${schema.cards.id})))`;

/** One lane's open cards from `offset`, at most `limit` (2 + 2 queries). Used by "Load more". */
export async function laneCardsPage(db: Db, origin: string, viewer: Viewer, listId: string, offset: number, limit: number): Promise<{ items: CardSummary[]; total: number }> {
  const open = and(eq(schema.cards.listId, listId), isNull(schema.cards.archivedAt))!;
  const [items, count] = await Promise.all([
    cardSummaries(db, origin, viewer, and(open, sql`${laneRank} >= ${offset}`, sql`${laneRank} < ${offset + limit}`)!),
    db.select({ n: sql<number>`count(*)` }).from(schema.cards).where(open).get(),
  ]);
  return { items, total: Number(count?.n ?? 0) };
}

/** Open cards per lane (1 query). */
async function laneTotals(db: Db, boardId: string): Promise<Record<string, number>> {
  const rows = await db
    .select({ listId: schema.cards.listId, n: sql<number>`count(*)` })
    .from(schema.cards)
    .where(and(eq(schema.cards.boardId, boardId), isNull(schema.cards.archivedAt)))
    .groupBy(schema.cards.listId)
    .all();
  return Object.fromEntries(rows.map((r) => [r.listId, Number(r.n)]));
}

/** `perLane` limits the cards sent to the first N of each lane; leave it out to send them all. */
export async function boardView(db: Db, origin: string, viewer: Viewer, board: typeof schema.boards.$inferSelect, project: ProjectRow, access: ProjectAccess, perLane?: number): Promise<Board> {
  const open = and(eq(schema.cards.boardId, board.id), isNull(schema.cards.archivedAt))!;
  const [{ byProject }, lanes, cards, labels, totals] = await Promise.all([
    loadMembers(db, origin, [project.id]),
    boardLanes(db, board.id),
    cardSummaries(db, origin, viewer, perLane ? and(open, sql`${laneRank} < ${perLane}`)! : open),
    boardLabels(db, board.id),
    laneTotals(db, board.id),
  ]);
  return {
    id: board.id,
    name: board.name,
    project: {
      id: project.id,
      name: project.name,
      key: project.key,
      entityIds: scopeToIds(project.entityScope) as EntityId[],
      status: project.status,
      members: byProject.get(project.id) ?? [],
      permissions: { canEdit: !access.archived, canManage: access.canManage },
    },
    lanes: lanes.map(laneView),
    cards,
    laneTotals: Object.fromEntries(lanes.map((l) => [l.id, totals[l.id] ?? 0])),
    labels,
  };
}

// ---------- Cards ----------

/**
 * Card summaries matching a condition on `cards`, in lane then card order.
 * One query for the cards (counts as sub-selects), one each for assignees and
 * labels, one for people: no per-card queries and no id lists (D1 allows 100 parameters).
 */
export async function cardSummaries(db: Db, origin: string, viewer: Viewer, cond: SQL): Promise<CardSummary[]> {
  const cards = schema.cards;
  const rows = await db
    .select({
      card: cards,
      done: laneFinished,
      checklistTotal: sql<number>`(select count(*) from checklist_items i where i.card_id = ${cards.id} and i.deleted_at is null)`,
      checklistDone: sql<number>`(select count(*) from checklist_items i where i.card_id = ${cards.id} and i.deleted_at is null and i.done_at is not null)`,
      comments: sql<number>`(select count(*) from card_comments m where m.card_id = ${cards.id} and m.deleted_at is null)`,
      attachments: sql<number>`(select count(*) from card_attachments a where a.card_id = ${cards.id} and a.deleted_at is null)`,
      watching: sql<number>`exists(select 1 from card_watchers w where w.card_id = ${cards.id} and w.user_id = ${viewer.id})`,
    })
    .from(cards)
    .innerJoin(schema.lists, eq(schema.lists.id, cards.listId))
    .where(cond)
    .orderBy(asc(schema.lists.position), asc(cards.position))
    .all();
  if (rows.length === 0) return [];
  const [assignees, labels] = await Promise.all([
    db
      .select({ cardId: schema.cardAssignees.cardId, userId: schema.cardAssignees.userId })
      .from(schema.cardAssignees)
      .innerJoin(cards, eq(cards.id, schema.cardAssignees.cardId))
      .where(cond)
      .orderBy(sql`${schema.cardAssignees}.rowid`)
      .all(),
    db
      .select({ cardId: schema.cardLabels.cardId, id: schema.labels.id, name: schema.labels.name, color: schema.labels.colorHex })
      .from(schema.cardLabels)
      .innerJoin(cards, eq(cards.id, schema.cardLabels.cardId))
      .innerJoin(schema.labels, eq(schema.labels.id, schema.cardLabels.labelId))
      .where(cond)
      .orderBy(sql`${schema.labels}.rowid`)
      .all(),
  ]);
  const refs = await loadPersonRefs(db, origin, assignees.map((a) => a.userId));
  return rows.map((r) => ({
    id: r.card.id,
    ref: r.card.reference,
    projectId: r.card.projectId,
    boardId: r.card.boardId,
    laneId: r.card.listId,
    title: r.card.title,
    labels: labels.filter((l) => l.cardId === r.card.id).map((l) => ({ id: l.id, name: l.name, color: l.color })),
    priority: r.card.priority,
    assignees: assignees.filter((a) => a.cardId === r.card.id).map((a) => refOrPlaceholder(refs, a.userId)),
    startOn: r.card.startOn,
    dueOn: r.card.dueOn,
    done: r.done,
    checklist: { done: Number(r.checklistDone), total: Number(r.checklistTotal) },
    commentCount: Number(r.comments),
    attachmentCount: Number(r.attachments),
    watching: Boolean(r.watching),
    archivedAt: iso(r.card.archivedAt),
    updatedAt: new Date(r.card.updatedAt).toISOString(),
  }));
}

export async function cardSummary(db: Db, origin: string, viewer: Viewer, cardId: string): Promise<CardSummary> {
  const [summary] = await cardSummaries(db, origin, viewer, eq(schema.cards.id, cardId));
  if (!summary) throw new Error("card vanished");
  return summary;
}

export function eventViews(
  rows: { id: string; projectId: string; kind: string; actorId: string; summary: string; at: number; card: { id: string; reference: string; title: string; boardId: string } | null }[],
  refs: Map<string, PersonRef>,
): ActivityEvent[] {
  return rows.map((e) => ({
    id: e.id,
    projectId: e.projectId,
    kind: e.kind as ActivityKind,
    actor: refOrPlaceholder(refs, e.actorId),
    summary: e.summary,
    at: new Date(e.at).toISOString(),
    card: e.card ? { id: e.card.id, ref: e.card.reference, title: e.card.title, boardId: e.card.boardId } : null,
  }));
}

export async function cardDetail(db: Db, origin: string, viewer: Viewer, card: CardRow, access: ProjectAccess): Promise<CardDetail> {
  const [summary, items, attachments, comments, watchers, history, { byProject }] = await Promise.all([
    cardSummary(db, origin, viewer, card.id),
    db.select().from(schema.checklistItems).where(and(eq(schema.checklistItems.cardId, card.id), isNull(schema.checklistItems.deletedAt))).orderBy(asc(schema.checklistItems.position)).all(),
    db
      .select()
      .from(schema.cardAttachments)
      .where(and(eq(schema.cardAttachments.cardId, card.id), isNull(schema.cardAttachments.deletedAt)))
      .orderBy(asc(schema.cardAttachments.uploadedAt), sql`${schema.cardAttachments}.rowid`)
      .all(),
    db
      .select()
      .from(schema.cardComments)
      .where(and(eq(schema.cardComments.cardId, card.id), isNull(schema.cardComments.deletedAt)))
      .orderBy(asc(schema.cardComments.createdAt), sql`${schema.cardComments}.rowid`)
      .all(),
    db.select().from(schema.cardWatchers).where(eq(schema.cardWatchers.cardId, card.id)).orderBy(sql`${schema.cardWatchers}.rowid`).all(),
    db
      .select()
      .from(schema.cardHistory)
      .where(eq(schema.cardHistory.cardId, card.id))
      .orderBy(desc(schema.cardHistory.at), sql`${schema.cardHistory}.rowid desc`)
      .all(),
    loadMembers(db, origin, [card.projectId]),
  ]);
  const members = byProject.get(card.projectId) ?? [];
  const ids = [
    card.createdBy,
    ...items.map((i) => i.doneBy ?? ""),
    ...attachments.map((a) => a.uploadedBy),
    ...comments.map((m) => m.authorId),
    ...watchers.map((w) => w.userId),
    ...history.map((h) => h.actorId),
  ];
  const refs = await loadPersonRefs(db, origin, ids);
  const ref = (id: string) => refOrPlaceholder(refs, id);
  const cardRef = { id: card.id, reference: card.reference, title: card.title, boardId: card.boardId };
  return {
    ...summary,
    description: card.description,
    checklistItems: items.map((i) => ({ id: i.id, text: i.text, done: i.doneAt !== null, doneBy: i.doneBy ? ref(i.doneBy) : null, doneAt: iso(i.doneAt) })),
    attachments: attachments.map((a) => ({ id: a.id, projectFileId: a.projectFileId ?? a.id, name: a.name, sizeBytes: a.sizeBytes, mimeType: a.mimeType, uploadedBy: ref(a.uploadedBy), uploadedAt: new Date(a.uploadedAt).toISOString(), ...(a.fileId ? { fileId: a.fileId } : {}) })),
    comments: comments.map((m) => ({
      id: m.id,
      author: ref(m.authorId),
      text: m.body,
      mentions: mentionsIn(m.body, members.map((x) => ({ id: x.person.id, name: x.person.name }))),
      createdAt: new Date(m.createdAt).toISOString(),
      editedAt: iso(m.editedAt),
    })),
    watchers: watchers.map((w) => ref(w.userId)),
    history: eventViews(history.map((h) => ({ ...h, card: cardRef })), refs),
    createdBy: ref(card.createdBy),
    createdAt: new Date(card.createdAt).toISOString(),
    permissions: { canEdit: !access.archived, canManage: access.canManage },
    source: await sourceOf(db, viewer, card),
    relief: await reliefView(db, origin, viewer, card, access, summary.done),
  };
}
