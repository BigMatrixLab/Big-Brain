import { schema, type Db } from "@big-brain/db";
import { and, asc, between, eq, gte, inArray, isNotNull, isNull, or } from "drizzle-orm";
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

/** An open card with a due date, as calendar sync needs it. */
export interface CalendarCard {
  id: string;
  projectId: string;
  projectName: string;
  reference: string;
  title: string;
  dueOn: string;
  updatedAt: number;
  /** True when it is assigned to the person; false when it is only in a project they lead. */
  assigned: boolean;
}

/** Most cards sent to one calendar, so the feed stays inside the CPU budget. */
const CALENDAR_CARD_LIMIT = 300;

/**
 * Calendar sync: open, unarchived cards with a due date on or after `fromDay` that are
 * assigned to the person in active projects they still belong to (Admins pass the
 * membership check), plus, with `includeLed`, every such card in projects they lead.
 * 1 or 2 queries.
 */
export async function calendarCardsFor(db: Db, person: Pick<Viewer, "id" | "level">, fromDay: string, includeLed: boolean): Promise<CalendarCard[]> {
  const k = schema.cards;
  const m = schema.projectMembers;
  const open = and(isNull(k.archivedAt), isNull(k.completedAt), isNotNull(k.dueOn), gte(k.dueOn, fromDay), eq(schema.projects.status, "active"));
  const columns = { id: k.id, projectId: k.projectId, projectName: schema.projects.name, reference: k.reference, title: k.title, dueOn: k.dueOn, updatedAt: k.updatedAt };
  const assigned = await db
    .select({ ...columns, memberId: m.userId })
    .from(k)
    .innerJoin(schema.cardAssignees, and(eq(schema.cardAssignees.cardId, k.id), eq(schema.cardAssignees.userId, person.id)))
    .innerJoin(schema.projects, eq(schema.projects.id, k.projectId))
    .leftJoin(m, and(eq(m.projectId, k.projectId), eq(m.userId, person.id), isNull(m.removedAt)))
    .where(open)
    .orderBy(asc(k.dueOn))
    .limit(CALENDAR_CARD_LIMIT)
    .all();
  const admin = isAdmin(person);
  const out: CalendarCard[] = assigned
    .filter((r) => admin || r.memberId !== null)
    .map(({ memberId: _member, ...r }) => ({ ...r, dueOn: r.dueOn as string, assigned: true }));
  if (!includeLed) return out;
  const seen = new Set(out.map((c) => c.id));
  const led = await db
    .select(columns)
    .from(k)
    .innerJoin(schema.projects, eq(schema.projects.id, k.projectId))
    .innerJoin(m, and(eq(m.projectId, k.projectId), eq(m.userId, person.id), eq(m.projectRole, "lead"), isNull(m.removedAt)))
    .where(open)
    .orderBy(asc(k.dueOn))
    .limit(CALENDAR_CARD_LIMIT)
    .all();
  for (const r of led) if (!seen.has(r.id)) out.push({ ...r, dueOn: r.dueOn as string, assigned: false });
  return out;
}

/** Everyone whose calendar a card change may touch: its assignees and the project's Leads. 1 query. */
export async function cardCalendarAudience(db: Db, cardId: string, projectId: string): Promise<string[]> {
  const rows = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(
      or(
        inArray(schema.users.id, db.select({ id: schema.cardAssignees.userId }).from(schema.cardAssignees).where(eq(schema.cardAssignees.cardId, cardId))),
        inArray(
          schema.users.id,
          db
            .select({ id: schema.projectMembers.userId })
            .from(schema.projectMembers)
            .where(and(eq(schema.projectMembers.projectId, projectId), eq(schema.projectMembers.projectRole, "lead"), isNull(schema.projectMembers.removedAt))),
        ),
      ),
    )
    .all();
  return rows.map((r) => r.id);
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
