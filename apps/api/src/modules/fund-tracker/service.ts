import { schema, type Db } from "@big-brain/db";
import type { FundOpportunityStage } from "@big-brain/types";
import { addDayKeys } from "@big-brain/shared";
import { and, asc, desc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { invalid } from "../../common/errors";
import type { Env } from "../../env";
import { newId } from "../../lib/ids";
import { opensTracker } from "./access";
import { fundCallAssignedItems } from "./notify";
import { snapshot } from "./queries";

// Who may use the Fund tracker, for other modules (search).
export { canUseTracker } from "./access";

/*
 * Exported services of the Fund tracker for the person hub (profile Work tab and offboarding).
 * Superadmin only: callers decide who may see these.
 */

const opp = schema.fundOpportunities;
const OPEN_STAGES: FundOpportunityStage[] = ["found", "applying", "applied"];

export interface PersonFundCall {
  id: string;
  title: string;
  funder: string;
  stage: FundOpportunityStage;
  closesOn: string | null;
  role: "owner" | "team";
}

/** Funding calls still in play (not approved, rejected or archived) that a person owns or works on (1 query). */
export async function fundCallsOfPerson(db: Db, userId: string): Promise<PersonFundCall[]> {
  const rows = await db
    .select()
    .from(opp)
    .where(and(isNull(opp.deletedAt), inArray(opp.stage, OPEN_STAGES)))
    .orderBy(asc(opp.closesOn), asc(opp.title))
    .all();
  return rows
    .filter((r) => r.ownerId === userId || (r.assigneeIds ?? []).includes(userId))
    .map((r) => ({ id: r.id, title: r.title, funder: r.funder, stage: r.stage, closesOn: r.closesOn, role: r.ownerId === userId ? ("owner" as const) : ("team" as const) }));
}

/**
 * Batch statements that give funding calls a new owner (or none), with history rows.
 * Each call must be one `fromId` owns. The new owner must be active and leaves the team list. The new owners are
 * told, in the same batch, one notice each (2 queries, plus 1 per new owner).
 */
export async function reassignFundCallItems(
  db: Db,
  input: { env: Env; fromId: string; actorId: string; actorName: string; handovers: readonly { id: string; ownerId: string | null }[]; now: number },
): Promise<{ items: BatchItem<"sqlite">[]; lines: string[] }> {
  if (input.handovers.length === 0) return { items: [], lines: [] };
  const owned = new Map((await fundCallsOfPerson(db, input.fromId)).filter((c) => c.role === "owner").map((c) => [c.id, c]));
  const rows = await db.select().from(opp).where(inArray(opp.id, input.handovers.map((h) => h.id))).all();
  const targetIds = input.handovers.map((h) => h.ownerId ?? "");
  const users = await db
    .select({ id: schema.users.id, name: schema.users.name, status: schema.users.status, level: schema.users.permissionLevel, access: schema.users.fundTrackerAccess })
    .from(schema.users)
    .where(inArray(schema.users.id, targetIds))
    .all();
  const user = new Map(users.map((u) => [u.id, u]));
  const items: BatchItem<"sqlite">[] = [];
  const lines: string[] = [];
  const received = new Map<string, { id: string; title: string }[]>();
  for (const h of input.handovers) {
    const row = rows.find((r) => r.id === h.id);
    if (!row || !owned.has(h.id)) invalid("One of the funding calls is not owned by this person any more. Reload the list.", { id: h.id });
    const to = h.ownerId === null ? null : user.get(h.ownerId);
    if (h.ownerId !== null && (!to || to.status !== "active" || h.ownerId === input.fromId)) invalid(`Pick an active person to own ${row.title}.`, { id: h.id });
    const assigneeIds = (row.assigneeIds ?? []).filter((id) => id !== h.ownerId);
    items.push(db.update(opp).set({ ownerId: h.ownerId, assigneeIds, updatedAt: input.now }).where(inArray(opp.id, [row.id])));
    items.push(
      db.insert(schema.fundOpportunityHistory).values({
        id: newId("foh", input.now),
        opportunityId: row.id,
        action: "edited",
        oldValue: snapshot(row),
        newValue: snapshot({ ...row, ownerId: h.ownerId, assigneeIds }),
        changedBy: input.actorId,
        changedAt: input.now,
      }),
    );
    if (h.ownerId) received.set(h.ownerId, [...(received.get(h.ownerId) ?? []), { id: row.id, title: row.title }]);
    lines.push(to ? `${row.title}: ${to.name} is the new owner` : `${row.title}: no owner`);
  }
  // One notice per new owner, however many calls they get: queries stay at one per person, not per call.
  for (const [toId, calls] of received) {
    items.push(...(await fundCallAssignedItems(db, input.env, { toId, canOpenTracker: opensTracker(user.get(toId)?.level ?? "member", user.get(toId)?.access ?? false), calls, actor: { id: input.actorId, name: input.actorName } })));
  }
  return { items, lines };
}

export interface ApprovedCall {
  id: string;
  title: string;
  projectId: string | null;
  fundId: string | null;
}

/**
 * Approved funding calls linked to any of these projects, directly (the call's project) or through
 * the fund it opened (`fundIds`, from Finance). Newest decision first. Superadmin only: callers
 * decide who may see them. (1 query)
 */
export async function approvedCallsForProjects(db: Db, input: { projectIds: readonly string[]; fundIds: readonly string[] }): Promise<ApprovedCall[]> {
  const links = [
    input.projectIds.length > 0 ? inArray(opp.projectId, [...input.projectIds]) : undefined,
    input.fundIds.length > 0 ? inArray(opp.fundId, [...input.fundIds]) : undefined,
  ].filter((c) => c !== undefined);
  if (links.length === 0) return [];
  const rows = await db
    .select()
    .from(opp)
    .where(and(isNull(opp.deletedAt), eq(opp.stage, "approved"), or(...links)))
    .orderBy(desc(opp.decidedAt), asc(opp.id))
    .all();
  return rows.map((r) => ({ id: r.id, title: r.title, projectId: r.projectId, fundId: r.fundId }));
}

export interface ClosingFundCall {
  id: string;
  title: string;
  funder: string;
  closesOn: string;
}

/**
 * Funding calls not yet submitted (Found or Applying) that close from `today` up to `withinDays` days later
 * (Dhaka day keys), soonest first. With `ownerId` only that person's calls. For Home's approvals inbox:
 * the caller decides who may see them. (1 query)
 */
export async function closingFundCalls(db: Db, input: { today: string; withinDays: number; ownerId?: string }): Promise<ClosingFundCall[]> {
  const rows = await db
    .select()
    .from(opp)
    .where(
      and(
        isNull(opp.deletedAt),
        inArray(opp.stage, ["found", "applying"]),
        gte(opp.closesOn, input.today),
        lte(opp.closesOn, addDayKeys(input.today, input.withinDays)),
        input.ownerId ? eq(opp.ownerId, input.ownerId) : undefined,
      ),
    )
    .orderBy(asc(opp.closesOn), asc(opp.title), asc(opp.id))
    .all();
  return rows.flatMap((r) => (r.closesOn ? [{ id: r.id, title: r.title, funder: r.funder, closesOn: r.closesOn }] : []));
}

export { searchFundCalls } from "./search";

export { historyForPerson as fundCallHistoryForPerson, historyForProject as fundCallHistoryForProject } from "./timeline";
