import { schema, type Db } from "@big-brain/db";
import { and, asc, between, eq, inArray, isNull, lte, or } from "drizzle-orm";
import { conflict, forbidden, notFound } from "../../common/errors";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";

/*
 * Exported services of the projects module. Other modules (meetings, chat, files,
 * logbook, dashboards) call these instead of reading project tables directly.
 * Owned and implemented by the projects module; signatures are a contract.
 */

export type ProjectRole = "lead" | "overseer" | "member";

export interface ProjectAccess {
  projectId: string;
  name: string;
  entityScope: "solutions" | "lab" | "both";
  archived: boolean;
  /** The viewer's role in the project, or null when they are not a member (Admins). */
  role: ProjectRole | null;
  isMember: boolean;
  /** Lead, Overseer, Admin or Superadmin: may manage members, boards, settings and meetings. */
  canManage: boolean;
}

/**
 * The viewer's access to a project. Admins and Superadmins always pass.
 * Throws not_found when it does not exist, forbidden when the viewer is not a member.
 */
export async function projectAccess(db: Db, viewer: Viewer, projectId: string): Promise<ProjectAccess> {
  const project = await db.select().from(schema.projects).where(eq(schema.projects.id, projectId)).get();
  if (!project) notFound("That project");
  const member = await db
    .select({ role: schema.projectMembers.projectRole })
    .from(schema.projectMembers)
    .where(and(eq(schema.projectMembers.projectId, projectId), eq(schema.projectMembers.userId, viewer.id), isNull(schema.projectMembers.removedAt)))
    .get();
  const admin = isAdmin(viewer);
  if (!member && !admin) forbidden("You are not a member of this project. Ask its Lead to add you if you need it.");
  const role = member?.role ?? null;
  return {
    projectId: project.id,
    name: project.name,
    entityScope: project.entityScope,
    archived: project.status === "archived",
    role,
    isMember: Boolean(member),
    canManage: admin || role === "lead" || role === "overseer",
  };
}

/** Current member ids of a project (Leads, Overseer and members). */
export async function projectMemberIds(db: Db, projectId: string): Promise<string[]> {
  const rows = await db
    .select({ userId: schema.projectMembers.userId })
    .from(schema.projectMembers)
    .where(and(eq(schema.projectMembers.projectId, projectId), isNull(schema.projectMembers.removedAt)))
    .orderBy(asc(schema.projectMembers.addedAt))
    .all();
  return rows.map((r) => r.userId);
}

/** Ids of projects the viewer can see (every project for Admins and Superadmins), archived excluded. */
export async function visibleProjectIds(db: Db, viewer: Viewer): Promise<string[]> {
  if (isAdmin(viewer)) {
    const rows = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.status, "active")).all();
    return rows.map((r) => r.id);
  }
  const rows = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .innerJoin(schema.projectMembers, eq(schema.projectMembers.projectId, schema.projects.id))
    .where(and(eq(schema.projectMembers.userId, viewer.id), isNull(schema.projectMembers.removedAt), eq(schema.projects.status, "active")))
    .all();
  return rows.map((r) => r.id);
}

/** Cards a person moved to a Done list between two instants (Log Book suggestions). */
export async function cardsCompletedBy(db: Db, userId: string, fromMs: number, toMs: number): Promise<{ reference: string; title: string; projectName: string }[]> {
  const rows = await db
    .select({ reference: schema.cards.reference, title: schema.cards.title, projectName: schema.projects.name })
    .from(schema.cards)
    .innerJoin(schema.lists, eq(schema.lists.id, schema.cards.listId))
    .innerJoin(schema.projects, eq(schema.projects.id, schema.cards.projectId))
    .where(and(eq(schema.cards.completedBy, userId), between(schema.cards.completedAt, fromMs, toMs), eq(schema.lists.isDone, true), isNull(schema.cards.archivedAt)))
    .orderBy(asc(schema.cards.completedAt))
    .all();
  return rows;
}

/** Where a card stands in the usual flow: worked on, waiting for a Lead or Overseer, or approved. */
export type CardStage = "progress" | "review" | "done";

/** To do (and any lane that is neither working, review nor done) gives null: it is not work yet. */
export function stageOfLane(lane: { name: string; isDone: boolean }): CardStage | null {
  if (lane.isDone) return "done";
  if (/review/i.test(lane.name)) return "review";
  if (/progress|doing|working/i.test(lane.name)) return "progress";
  return null;
}

export interface LogBookCard {
  reference: string;
  title: string;
  projectName: string;
  stage: CardStage | "todo";
  /** Who moved a Done card out of review, as the card records it. Null unless the stage is done. */
  approvedBy: string | null;
}

/**
 * The cards people are assigned to, for the Log Book import: in progress, in review or done, and (with `withTodo`)
 * still to do. Done cards count in the week they were approved; the others as long as they existed by the end of
 * that week. One query for everyone, at most 60 cards each, grouped by person.
 */
export async function cardsForLogBookMany(db: Db, userIds: readonly string[], fromMs: number, toMs: number, withTodo = false): Promise<Map<string, LogBookCard[]>> {
  const out = new Map<string, LogBookCard[]>();
  if (userIds.length === 0) return out;
  const rows = await db
    .select({
      userId: schema.cardAssignees.userId,
      reference: schema.cards.reference,
      title: schema.cards.title,
      projectName: schema.projects.name,
      laneName: schema.lists.name,
      isDone: schema.lists.isDone,
      completedBy: schema.cards.completedBy,
    })
    .from(schema.cards)
    .innerJoin(schema.cardAssignees, and(eq(schema.cardAssignees.cardId, schema.cards.id), inArray(schema.cardAssignees.userId, [...userIds])))
    .innerJoin(schema.lists, eq(schema.lists.id, schema.cards.listId))
    .innerJoin(schema.projects, eq(schema.projects.id, schema.cards.projectId))
    .where(
      and(
        isNull(schema.cards.archivedAt),
        lte(schema.cards.createdAt, toMs),
        or(and(eq(schema.lists.isDone, true), between(schema.cards.completedAt, fromMs, toMs)), eq(schema.lists.isDone, false)),
      ),
    )
    .orderBy(asc(schema.cards.completedAt), asc(schema.cards.updatedAt))
    .limit(1500)
    .all();
  const names = await userStatuses(db, rows.flatMap((r) => (r.completedBy ? [r.completedBy] : [])));
  for (const r of rows) {
    const stage = stageOfLane({ name: r.laneName, isDone: r.isDone }) ?? (withTodo ? "todo" : null);
    if (!stage) continue;
    const mine = out.get(r.userId) ?? [];
    if (mine.length >= 60) continue;
    mine.push({ reference: r.reference, title: r.title, projectName: r.projectName, stage, approvedBy: stage === "done" && r.completedBy ? (names.get(r.completedBy)?.name ?? null) : null });
    out.set(r.userId, mine);
  }
  return out;
}

/** One person's cards for the Log Book import (see cardsForLogBookMany). */
export async function cardsForLogBook(db: Db, userId: string, fromMs: number, toMs: number, withTodo = false): Promise<LogBookCard[]> {
  return (await cardsForLogBookMany(db, [userId], fromMs, toMs, withTodo)).get(userId) ?? [];
}

// ---------- Internal helpers for this module's routes ----------

/** Edit access: members and Admins, never in an archived project. */
export function assertEditable(access: ProjectAccess): void {
  if (access.archived) conflict("This project is archived. Restore it to make changes.");
}

export function assertManage(access: ProjectAccess): void {
  if (!access.canManage) forbidden("Only the project's Leads, its Overseer and Admins can change its settings.");
}

export async function userStatuses(db: Db, ids: readonly string[]): Promise<Map<string, { name: string; status: string }>> {
  const unique = [...new Set(ids)];
  const out = new Map<string, { name: string; status: string }>();
  if (unique.length === 0) return out;
  const rows = await db.select({ id: schema.users.id, name: schema.users.name, status: schema.users.status }).from(schema.users).where(inArray(schema.users.id, unique)).all();
  for (const r of rows) out.set(r.id, { name: r.name, status: r.status });
  return out;
}

export { cardTarget, newCardItems, touchProject, type CardTarget, type NewCardInput } from "./card-create";
export * from "./person-service";

/** Reference and project of cards by id (for chips on other modules' screens). Unknown ids are left out. */
export async function cardRefs(db: Db, ids: readonly string[]): Promise<Map<string, { id: string; reference: string; projectId: string }>> {
  const unique = [...new Set(ids)];
  const out = new Map<string, { id: string; reference: string; projectId: string }>();
  for (let i = 0; i < unique.length; i += 80) {
    const rows = await db
      .select({ id: schema.cards.id, reference: schema.cards.reference, projectId: schema.cards.projectId })
      .from(schema.cards)
      .where(inArray(schema.cards.id, unique.slice(i, i + 80)))
      .all();
    for (const r of rows) out.set(r.id, r);
  }
  return out;
}

export { searchCards, searchProjects } from "./search";

export { historyForPerson as cardHistoryForPerson, historyForProject as cardHistoryForProject } from "./timeline";
