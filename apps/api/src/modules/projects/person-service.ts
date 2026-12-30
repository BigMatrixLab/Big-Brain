import { laneFinished } from "./finished";
import { schema, type Db } from "@big-brain/db";
import type { PersonRef, ProjectRole } from "@big-brain/types";
import { and, asc, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { conflict, invalid } from "../../common/errors";
import { loadPersonRefs } from "../../common/people";
import { projectConversationMemberItems } from "../chat/service";
import { activityItems } from "./history";

/*
 * Exported services of the projects module for the person hub (profile tabs and offboarding).
 * The people module calls these instead of reading project tables.
 */

type Item = BatchItem<"sqlite">;
const pm = schema.projectMembers;

export interface PersonProject {
  projectId: string;
  name: string;
  key: string;
  status: "active" | "archived";
  role: ProjectRole;
}

/** Projects a person is a member of (2 queries). With `sharedWith`, only those that person is also a member of. */
export async function projectsOfPerson(db: Db, userId: string, options: { sharedWith?: string } = {}): Promise<PersonProject[]> {
  const rows = await db
    .select({ projectId: schema.projects.id, name: schema.projects.name, key: schema.projects.key, status: schema.projects.status, role: pm.projectRole })
    .from(pm)
    .innerJoin(schema.projects, eq(schema.projects.id, pm.projectId))
    .where(and(eq(pm.userId, userId), isNull(pm.removedAt)))
    .orderBy(asc(schema.projects.name))
    .all();
  if (!options.sharedWith) return rows;
  const mine = await db.select({ projectId: pm.projectId }).from(pm).where(and(eq(pm.userId, options.sharedWith), isNull(pm.removedAt))).all();
  const shared = new Set(mine.map((m) => m.projectId));
  return rows.filter((r) => shared.has(r.projectId));
}

/** True when `leaderId` is a Lead of any project `personId` is a member of (2 queries). */
export async function leadsProjectOf(db: Db, leaderId: string, personId: string): Promise<boolean> {
  const theirs = await db.select({ projectId: pm.projectId }).from(pm).where(and(eq(pm.userId, personId), isNull(pm.removedAt))).all();
  if (theirs.length === 0) return false;
  const [row] = await db
    .select({ n: count() })
    .from(pm)
    .where(and(eq(pm.userId, leaderId), eq(pm.projectRole, "lead"), isNull(pm.removedAt), inArray(pm.projectId, theirs.map((t) => t.projectId))));
  return (row?.n ?? 0) > 0;
}

/** Everyone who is a member of a project that `leaderId` leads, the leader included (2 queries). */
export async function peopleLedBy(db: Db, leaderId: string): Promise<string[]> {
  const led = await db.select({ projectId: pm.projectId }).from(pm).where(and(eq(pm.userId, leaderId), eq(pm.projectRole, "lead"), isNull(pm.removedAt))).all();
  if (led.length === 0) return [];
  const rows = await db.select({ userId: pm.userId }).from(pm).where(and(isNull(pm.removedAt), inArray(pm.projectId, led.map((l) => l.projectId)))).all();
  return [...new Set(rows.map((r) => r.userId))];
}

export interface PersonOpenCard {
  id: string;
  reference: string;
  title: string;
  dueOn: string | null;
  laneName: string;
  projectId: string;
  projectName: string;
  projectKey: string;
}

/** Cards assigned to a person that are not done or archived, in active projects (1 query). */
export async function openCardsOfPerson(db: Db, userId: string, projectIds?: readonly string[]): Promise<PersonOpenCard[]> {
  if (projectIds && projectIds.length === 0) return [];
  return db
    .select({
      id: schema.cards.id,
      reference: schema.cards.reference,
      title: schema.cards.title,
      dueOn: schema.cards.dueOn,
      laneName: schema.lists.name,
      projectId: schema.projects.id,
      projectName: schema.projects.name,
      projectKey: schema.projects.key,
    })
    .from(schema.cardAssignees)
    .innerJoin(schema.cards, eq(schema.cards.id, schema.cardAssignees.cardId))
    .innerJoin(schema.lists, eq(schema.lists.id, schema.cards.listId))
    .innerJoin(schema.projects, eq(schema.projects.id, schema.cards.projectId))
    .where(
      and(
        eq(schema.cardAssignees.userId, userId),
        sql`not ${laneFinished}`,
        isNull(schema.cards.archivedAt),
        eq(schema.projects.status, "active"),
        projectIds ? inArray(schema.cards.projectId, [...projectIds]) : undefined,
      ),
    )
    .orderBy(asc(schema.cards.dueOn), asc(schema.cards.reference))
    .all();
}

/** Active members of each project, as person refs (2 queries). */
export async function membersOfProjects(db: Db, origin: string, projectIds: readonly string[]): Promise<Record<string, PersonRef[]>> {
  const out: Record<string, PersonRef[]> = {};
  for (const id of projectIds) out[id] = [];
  if (projectIds.length === 0) return out;
  const rows = await db
    .select({ projectId: pm.projectId, userId: pm.userId })
    .from(pm)
    .innerJoin(schema.users, eq(schema.users.id, pm.userId))
    .where(and(isNull(pm.removedAt), inArray(pm.projectId, [...projectIds]), ne(schema.users.status, "deactivated")))
    .orderBy(asc(pm.addedAt))
    .all();
  const refs = await loadPersonRefs(db, origin, rows.map((r) => r.userId));
  for (const r of rows) {
    const ref = refs.get(r.userId);
    if (ref) (out[r.projectId] ??= []).push(ref);
  }
  return out;
}

export interface Leadership {
  projectId: string;
  name: string;
  key: string;
  role: "lead" | "overseer";
  /** True when nobody else holds the role, so a replacement is required. */
  replacementRequired: boolean;
}

/** Active projects where the person is a Lead or the Overseer (3 queries). */
export async function leadershipOf(db: Db, userId: string): Promise<Leadership[]> {
  const mine = (await projectsOfPerson(db, userId)).filter((p) => p.status === "active" && p.role !== "member");
  if (mine.length === 0) return [];
  const leads = await db
    .select({ projectId: pm.projectId, n: count() })
    .from(pm)
    .where(and(eq(pm.projectRole, "lead"), isNull(pm.removedAt), inArray(pm.projectId, mine.map((p) => p.projectId))))
    .groupBy(pm.projectId)
    .all();
  const leadCount = new Map(leads.map((l) => [l.projectId, l.n]));
  return mine.map((p) => ({
    projectId: p.projectId,
    name: p.name,
    key: p.key,
    role: p.role as "lead" | "overseer",
    replacementRequired: p.role === "overseer" || (leadCount.get(p.projectId) ?? 0) <= 1,
  }));
}

export interface CardHandover {
  cardId: string;
  assignTo: string | null;
}

export type ReceivedCards = Map<string, { reference: string; title: string; projectId: string }[]>;

/**
 * Batch statements that reassign (or unassign) a person's open cards, with card history rows.
 * Each card must be open and assigned to `fromId`, and a new assignee must be an active member of its project.
 * Returns the statements, a plain line per card and the cards each receiver got (4 queries).
 */
export async function reassignCardItems(
  db: Db,
  input: { fromId: string; actorId: string; handovers: readonly CardHandover[]; now: number },
): Promise<{ items: Item[]; lines: string[]; received: ReceivedCards }> {
  const received: ReceivedCards = new Map();
  if (input.handovers.length === 0) return { items: [], lines: [], received };
  const open = new Map((await openCardsOfPerson(db, input.fromId)).map((c) => [c.id, c]));
  const projectIds = [...new Set(input.handovers.map((h) => open.get(h.cardId)?.projectId).filter((p): p is string => Boolean(p)))];
  const members = new Map<string, Set<string>>();
  if (projectIds.length > 0) {
    const rows = await db
      .select({ projectId: pm.projectId, userId: pm.userId })
      .from(pm)
      .innerJoin(schema.users, eq(schema.users.id, pm.userId))
      .where(and(isNull(pm.removedAt), eq(schema.users.status, "active"), inArray(pm.projectId, projectIds)))
      .all();
    for (const r of rows) members.set(r.projectId, (members.get(r.projectId) ?? new Set()).add(r.userId));
  }
  const nameRows = await db
    .select({ id: schema.users.id, name: schema.users.name })
    .from(schema.users)
    .where(inArray(schema.users.id, [input.fromId, ...input.handovers.map((h) => h.assignTo ?? "")]))
    .all();
  const names = new Map(nameRows.map((u) => [u.id, u.name]));
  const from = names.get(input.fromId) ?? "the person";
  const items: Item[] = [];
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const h of input.handovers) {
    const card = open.get(h.cardId);
    if (!card) invalid("One of the cards is not open and assigned to this person any more. Reload the list.", { cardId: h.cardId });
    if (seen.has(h.cardId)) invalid("A card can only be listed once.", { cardId: h.cardId });
    seen.add(h.cardId);
    if (h.assignTo !== null && !members.get(card.projectId)?.has(h.assignTo)) {
      invalid(`Assign ${card.reference} to an active member of ${card.projectName}.`, { cardId: h.cardId });
    }
    items.push(db.delete(schema.cardAssignees).where(and(eq(schema.cardAssignees.cardId, card.id), eq(schema.cardAssignees.userId, input.fromId))));
    if (h.assignTo !== null) {
      items.push(db.insert(schema.cardAssignees).values({ cardId: card.id, userId: h.assignTo, assignedBy: input.actorId }).onConflictDoNothing());
      items.push(db.insert(schema.cardWatchers).values({ cardId: card.id, userId: h.assignTo }).onConflictDoNothing());
      received.set(h.assignTo, [...(received.get(h.assignTo) ?? []), { reference: card.reference, title: card.title, projectId: card.projectId }]);
    }
    const to = h.assignTo === null ? null : (names.get(h.assignTo) ?? "someone");
    items.push(
      ...activityItems(db, {
        projectId: card.projectId,
        cardId: card.id,
        actorId: input.actorId,
        now: input.now,
        events: [{ kind: "card_assigned", summary: to === null ? `unassigned ${from} (offboarding)` : `reassigned this card from ${from} to ${to} (offboarding)` }],
      }),
    );
    lines.push(to === null ? `${card.reference} unassigned` : `${card.reference} given to ${to}`);
  }
  return { items, lines, received };
}

export interface LeadershipHandover {
  projectId: string;
  role: "lead" | "overseer";
  replaceWith: string | null;
}

export type ReceivedProjects = Map<string, { projectId: string; projectName: string; role: "lead" | "overseer" }[]>;

/**
 * Batch statements that take a person out of the projects they lead or oversee, naming a replacement.
 * A project must keep a Lead and an Overseer, so removal without a replacement is refused where
 * they hold the only such role. Channel membership follows the project (3 queries per project).
 */
export async function replaceLeadershipItems(
  db: Db,
  input: { personId: string; actorId: string; handovers: readonly LeadershipHandover[]; now: number },
): Promise<{ items: Item[]; lines: string[]; received: ReceivedProjects }> {
  const received: ReceivedProjects = new Map();
  if (input.handovers.length === 0) return { items: [], lines: [], received };
  const held = new Map((await leadershipOf(db, input.personId)).map((l) => [`${l.projectId}:${l.role}`, l]));
  const projectIds = [...new Set(input.handovers.map((h) => h.projectId))];
  const memberRows = await db.select({ projectId: pm.projectId, userId: pm.userId, role: pm.projectRole, removedAt: pm.removedAt }).from(pm).where(inArray(pm.projectId, projectIds)).all();
  const userRows = await db
    .select({ id: schema.users.id, name: schema.users.name, status: schema.users.status })
    .from(schema.users)
    .where(inArray(schema.users.id, [input.personId, ...input.handovers.map((h) => h.replaceWith ?? "")]))
    .all();
  const user = new Map(userRows.map((u) => [u.id, u]));
  const personName = user.get(input.personId)?.name ?? "the person";
  const items: Item[] = [];
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const h of input.handovers) {
    const mine = held.get(`${h.projectId}:${h.role}`);
    if (!mine) invalid(`${personName} is not ${h.role === "lead" ? "a Lead" : "the Overseer"} of that project any more. Reload the list.`, { projectId: h.projectId });
    const key = `${h.projectId}:${h.role}`;
    if (seen.has(key)) invalid("A project can only be listed once per role.", { projectId: h.projectId });
    seen.add(key);
    const word = h.role === "lead" ? "Lead" : "Overseer";
    const rows = memberRows.filter((m) => m.projectId === h.projectId);
    const live = rows.filter((m) => m.removedAt === null);
    const to = h.replaceWith === null ? undefined : user.get(h.replaceWith);
    if (h.replaceWith === null) {
      if (mine.replacementRequired) {
        conflict(
          h.role === "overseer"
            ? `${personName} is the Overseer of ${mine.name}. A project needs exactly one Overseer, so pick a replacement.`
            : `${personName} is the only Lead of ${mine.name}. A project needs at least one Lead, so pick a replacement.`,
          { projectId: h.projectId },
        );
      }
    } else {
      if (!to || to.status !== "active" || h.replaceWith === input.personId) invalid(`Pick an active person to take over ${mine.name}.`, { projectId: h.projectId });
      const current = live.find((m) => m.userId === h.replaceWith)?.role;
      if (current && current !== "member" && current !== h.role) invalid(`${to.name} already holds another role in ${mine.name}. Pick someone else.`, { projectId: h.projectId });
    }
    // The person leaves the project first, so the one-Overseer rule holds for the next statement.
    items.push(db.update(pm).set({ removedAt: input.now, removedBy: input.actorId }).where(and(eq(pm.projectId, h.projectId), eq(pm.userId, input.personId))));
    const events: { kind: "member_removed" | "member_added"; summary: string }[] = [{ kind: "member_removed", summary: `removed ${personName} from the project (offboarding)` }];
    let nextMembers = live.filter((m) => m.userId !== input.personId).map((m) => m.userId);
    if (h.replaceWith !== null && to) {
      const values = { projectRole: h.role, addedBy: input.actorId, addedAt: input.now, removedAt: null, removedBy: null };
      items.push(
        rows.some((m) => m.userId === h.replaceWith)
          ? db.update(pm).set(values).where(and(eq(pm.projectId, h.projectId), eq(pm.userId, h.replaceWith)))
          : db.insert(pm).values({ projectId: h.projectId, userId: h.replaceWith, ...values }),
      );
      events.push({ kind: "member_added", summary: `made ${to.name} ${h.role === "lead" ? "a Lead" : "the Overseer"}` });
      nextMembers = [...new Set([...nextMembers, h.replaceWith])];
      received.set(h.replaceWith, [...(received.get(h.replaceWith) ?? []), { projectId: h.projectId, projectName: mine.name, role: h.role }]);
    }
    items.push(...activityItems(db, { projectId: h.projectId, actorId: input.actorId, now: input.now, events }));
    items.push(...(await projectConversationMemberItems(db, { projectId: h.projectId, memberIds: nextMembers, now: input.now })));
    lines.push(to ? `${mine.name}: ${to.name} takes over as ${word}` : `${mine.name}: ${personName} removed as ${word}`);
  }
  return { items, lines, received };
}

/** Name and key of projects by id, archived ones included (1 query). */
export async function projectRefsOf(db: Db, ids: readonly string[]): Promise<Map<string, { id: string; name: string; key: string }>> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (unique.length === 0) return new Map();
  const rows = await db.select({ id: schema.projects.id, name: schema.projects.name, key: schema.projects.key }).from(schema.projects).where(inArray(schema.projects.id, unique)).all();
  return new Map(rows.map((r) => [r.id, r]));
}
