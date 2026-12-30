import { schema, type Db } from "@big-brain/db";
import { noReturnAt } from "@big-brain/shared";
import type { CardRelief } from "@big-brain/types";
import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import type { Viewer } from "../../common/session";
import type { ProjectAccess } from "./service";

/*
 * Relief from a card (feature plan, "Projects"): someone assigned by another person asks to be taken off, with a
 * reason, until 24 hours before the card is due. Whoever assigned them, or a Lead, Overseer or Admin, answers.
 */

type CardRow = typeof schema.cards.$inferSelect;
const ca = schema.cardAssignees;
const rr = schema.cardReliefRequests;

/** Assigned by someone else and not managing the project: they cannot take themselves off the card. */
export function boundToCard(assignedBy: string | null, viewerId: string, access: ProjectAccess): boolean {
  return assignedBy !== viewerId && !access.canManage;
}

/** Open requests on a card from people still assigned to it, with who assigned them. */
export async function openRequests(db: Db, cardId: string) {
  return db
    .select({ id: rr.id, userId: rr.userId, reason: rr.reason, askedAt: rr.askedAt, assignedBy: ca.assignedBy })
    .from(rr)
    .innerJoin(ca, and(eq(ca.cardId, rr.cardId), eq(ca.userId, rr.userId)))
    .where(and(eq(rr.cardId, cardId), eq(rr.status, "open")))
    .orderBy(asc(rr.askedAt))
    .all();
}

export function mayAnswer(request: { userId: string; assignedBy: string | null }, viewerId: string, access: ProjectAccess): boolean {
  return request.userId !== viewerId && (request.assignedBy === viewerId || access.canManage);
}

/** The relief part of a card for one viewer. A reason is only for the person who gave it and those who can answer. */
export async function reliefView(db: Db, origin: string, viewer: Viewer, card: CardRow, access: ProjectAccess, finished: boolean): Promise<CardRelief> {
  const at = noReturnAt(card.dueOn);
  if (finished || card.archivedAt || access.archived) return { noReturnAt: at, applies: false, requests: [] };
  const [mine, open] = await Promise.all([
    db.select({ assignedBy: ca.assignedBy }).from(ca).where(and(eq(ca.cardId, card.id), eq(ca.userId, viewer.id))).get(),
    openRequests(db, card.id),
  ]);
  const seen = open.filter((r) => r.userId === viewer.id || mayAnswer(r, viewer.id, access));
  const refs = await loadPersonRefs(db, origin, seen.map((r) => r.userId));
  return {
    noReturnAt: at,
    applies: mine !== undefined && boundToCard(mine.assignedBy, viewer.id, access),
    requests: seen.map((r) => ({
      id: r.id,
      person: refOrPlaceholder(refs, r.userId),
      reason: r.reason,
      askedAt: new Date(r.askedAt).toISOString(),
      canAnswer: mayAnswer(r, viewer.id, access),
    })),
  };
}

/** Who hears about a request: the person who assigned them while they can still open the project, else its Leads and Overseer. */
export async function reliefRecipients(db: Db, projectId: string, assignedBy: string | null): Promise<string[]> {
  const pm = schema.projectMembers;
  const u = schema.users;
  const rows = await db
    .select({ id: u.id, level: u.permissionLevel, role: pm.projectRole })
    .from(u)
    .leftJoin(pm, and(eq(pm.userId, u.id), eq(pm.projectId, projectId), isNull(pm.removedAt)))
    .where(and(eq(u.status, "active"), or(eq(u.id, assignedBy ?? ""), inArray(pm.projectRole, ["lead", "overseer"]))))
    .all();
  const assigner = rows.find((r) => r.id === assignedBy && (r.role !== null || r.level !== "member"));
  return assigner ? [assigner.id] : rows.filter((r) => r.role === "lead" || r.role === "overseer").map((r) => r.id);
}

/** Closes the open requests of people who are taken off a card. */
export function closeRequests(db: Db, input: { cardId: string; userIds: readonly string[]; status: "relieved" | "declined" | "withdrawn"; by: string; givenTo?: string | null; now: number }) {
  return db
    .update(rr)
    .set({ status: input.status, answeredAt: input.now, answeredBy: input.by, givenTo: input.givenTo ?? null })
    .where(and(eq(rr.cardId, input.cardId), inArray(rr.userId, [...input.userIds]), eq(rr.status, "open")));
}
