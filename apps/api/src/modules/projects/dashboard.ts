import { schema, type Db } from "@big-brain/db";
import { dhakaToUtc } from "@big-brain/shared";
import type { DashboardCard, DashboardEntityFilter, DashboardProject, DashboardProjectStatus, EntityId } from "@big-brain/types";
import { and, count, eq, inArray, isNull } from "drizzle-orm";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";

/*
 * Read models for Home and the entity dashboard (apps/api/src/modules/dashboards).
 * Exported services of the projects module, so dashboards never read project tables.
 */

const DAY_MS = 86_400_000;

/** Due dates are the end of the working day: 18:00 Dhaka on the due day. */
export function dueAtFromDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return dhakaToUtc(y, m, d, 18, 0).toISOString();
}

function entityOf(scope: "solutions" | "lab" | "both"): EntityId {
  return scope === "both" ? "solutions" : scope;
}

function inEntity(scope: "solutions" | "lab" | "both", entity: DashboardEntityFilter): boolean {
  return entity === "all" || scope === "both" || scope === entity;
}

/** Project health from its overdue cards: none is on track, one is at risk, more is behind. */
export function projectStatus(overdue: number): DashboardProjectStatus {
  if (overdue === 0) return "on_track";
  return overdue === 1 ? "at_risk" : "behind";
}

interface OpenCard {
  id: string;
  reference: string;
  title: string;
  projectId: string;
  laneName: string;
  dueOn: string | null;
  done: boolean;
}

interface ProjectRow {
  id: string;
  name: string;
  entityScope: "solutions" | "lab" | "both";
}

async function activeProjects(db: Db, entity: DashboardEntityFilter, ids?: readonly string[]): Promise<ProjectRow[]> {
  const cond = ids ? and(eq(schema.projects.status, "active"), inArray(schema.projects.id, [...ids])) : eq(schema.projects.status, "active");
  if (ids && ids.length === 0) return [];
  const rows = await db.select({ id: schema.projects.id, name: schema.projects.name, entityScope: schema.projects.entityScope }).from(schema.projects).where(cond).all();
  return rows.filter((p) => inEntity(p.entityScope, entity));
}

async function cardsOf(db: Db, projectIds: readonly string[]): Promise<OpenCard[]> {
  if (projectIds.length === 0) return [];
  const rows = await db
    .select({
      id: schema.cards.id,
      reference: schema.cards.reference,
      title: schema.cards.title,
      projectId: schema.cards.projectId,
      laneName: schema.lists.name,
      dueOn: schema.cards.dueOn,
      done: schema.lists.isDone,
    })
    .from(schema.cards)
    .innerJoin(schema.lists, eq(schema.lists.id, schema.cards.listId))
    .innerJoin(schema.boards, eq(schema.boards.id, schema.cards.boardId))
    .where(and(inArray(schema.cards.projectId, [...projectIds]), isNull(schema.cards.archivedAt), isNull(schema.lists.archivedAt), isNull(schema.boards.archivedAt)))
    .all();
  return rows;
}

/** Assignees, checklist progress and comment counts for cards, in three queries. */
async function decorate(db: Db, origin: string, cards: OpenCard[], projects: Map<string, ProjectRow>): Promise<DashboardCard[]> {
  if (cards.length === 0) return [];
  const ids = cards.map((c) => c.id);
  const [assignees, items, comments] = await Promise.all([
    db.select().from(schema.cardAssignees).where(inArray(schema.cardAssignees.cardId, ids)).all(),
    db
      .select({ cardId: schema.checklistItems.cardId, doneAt: schema.checklistItems.doneAt })
      .from(schema.checklistItems)
      .where(and(inArray(schema.checklistItems.cardId, ids), isNull(schema.checklistItems.deletedAt)))
      .all(),
    db
      .select({ cardId: schema.cardComments.cardId, n: count() })
      .from(schema.cardComments)
      .where(and(inArray(schema.cardComments.cardId, ids), isNull(schema.cardComments.deletedAt)))
      .groupBy(schema.cardComments.cardId)
      .all(),
  ]);
  const refs = await loadPersonRefs(db, origin, assignees.map((a) => a.userId));
  return cards.map((c) => {
    const project = projects.get(c.projectId) as ProjectRow;
    const mine = items.filter((i) => i.cardId === c.id);
    const commentCount = comments.find((x) => x.cardId === c.id)?.n ?? 0;
    const card: DashboardCard = {
      id: c.id,
      ref: c.reference,
      title: c.title,
      project: { id: project.id, name: project.name, entityId: entityOf(project.entityScope) },
      laneName: c.laneName,
      dueAt: c.dueOn ? dueAtFromDay(c.dueOn) : null,
      assignees: assignees.filter((a) => a.cardId === c.id).map((a) => refOrPlaceholder(refs, a.userId)),
    };
    if (mine.length > 0) card.checklist = { done: mine.filter((i) => i.doneAt !== null).length, total: mine.length };
    if (commentCount > 0) card.commentCount = commentCount;
    return card;
  });
}

const byDue = (a: DashboardCard, b: DashboardCard) => (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999");

/** My open cards on active projects, overdue or due within 7 days, soonest first. */
export async function myDueCards(db: Db, origin: string, userId: string, todayKey: string): Promise<DashboardCard[]> {
  const assigned = await db.select({ cardId: schema.cardAssignees.cardId }).from(schema.cardAssignees).where(eq(schema.cardAssignees.userId, userId)).all();
  if (assigned.length === 0) return [];
  const projectRows = await db
    .selectDistinct({ projectId: schema.cards.projectId })
    .from(schema.cards)
    .where(inArray(schema.cards.id, assigned.map((a) => a.cardId)))
    .all();
  const projects = await activeProjects(db, "all", projectRows.map((p) => p.projectId));
  const byId = new Map(projects.map((p) => [p.id, p]));
  const mineIds = new Set(assigned.map((a) => a.cardId));
  const limit = Date.parse(todayKey) + 7 * DAY_MS;
  const cards = (await cardsOf(db, projects.map((p) => p.id))).filter(
    (c) => mineIds.has(c.id) && !c.done && c.dueOn !== null && Date.parse(c.dueOn) <= limit,
  );
  return (await decorate(db, origin, cards, byId)).sort(byDue);
}

/** Open cards on active projects due on one of these Dhaka days, with assignee ids (scheduled due notices). */
export async function openCardsDueOn(db: Db, days: readonly string[]): Promise<{ reference: string; title: string; projectId: string; projectName: string; dueOn: string; assigneeIds: string[] }[]> {
  if (days.length === 0) return [];
  const projects = await activeProjects(db, "all");
  const due = (await cardsOf(db, projects.map((p) => p.id))).filter((c) => !c.done && c.dueOn !== null && days.includes(c.dueOn));
  if (due.length === 0) return [];
  const assignees = await db.select().from(schema.cardAssignees).where(inArray(schema.cardAssignees.cardId, due.map((c) => c.id))).all();
  return due.map((c) => ({
    reference: c.reference,
    title: c.title,
    projectId: c.projectId,
    projectName: projects.find((p) => p.id === c.projectId)?.name ?? "",
    dueOn: c.dueOn as string,
    assigneeIds: assignees.filter((a) => a.cardId === c.id).map((a) => a.userId),
  }));
}

/** Active projects with health, and every overdue card, for the entity dashboard. */
export async function projectHealth(
  db: Db,
  origin: string,
  entity: DashboardEntityFilter,
  todayKey: string,
): Promise<{ projects: DashboardProject[]; overdueCards: DashboardCard[] }> {
  const projects = await activeProjects(db, entity);
  const byId = new Map(projects.map((p) => [p.id, p]));
  const ids = projects.map((p) => p.id);
  const [cards, members] = await Promise.all([
    cardsOf(db, ids),
    ids.length
      ? db.select().from(schema.projectMembers).where(and(inArray(schema.projectMembers.projectId, ids), isNull(schema.projectMembers.removedAt))).all()
      : Promise.resolve([]),
  ]);
  const overdue = cards.filter((c) => !c.done && c.dueOn !== null && c.dueOn < todayKey);
  const refs = await loadPersonRefs(db, origin, members.map((m) => m.userId));
  const health: DashboardProject[] = projects
    .map((p) => {
      const own = members.filter((m) => m.projectId === p.id);
      const lead = own.find((m) => m.projectRole === "lead") ?? own[0];
      const overseer = own.find((m) => m.projectRole === "overseer");
      const overdueHere = overdue.filter((c) => c.projectId === p.id).length;
      return {
        id: p.id,
        name: p.name,
        entityId: entityOf(p.entityScope),
        status: projectStatus(overdueHere),
        lead: refOrPlaceholder(refs, lead?.userId ?? ""),
        overseer: overseer ? refOrPlaceholder(refs, overseer.userId) : null,
        memberCount: own.length,
        openCards: cards.filter((c) => c.projectId === p.id && !c.done).length,
        overdueCards: overdueHere,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return { projects: health, overdueCards: (await decorate(db, origin, overdue, byId)).sort(byDue) };
}
