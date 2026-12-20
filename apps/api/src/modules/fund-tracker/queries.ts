import { schema, type Db } from "@big-brain/db";
import type { EntityId, FundOpportunity } from "@big-brain/types";
import { and, eq, inArray, isNotNull, isNull, type SQL } from "drizzle-orm";
import type { Context } from "hono";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import type { AppEnv } from "../../env";

// Readers for the Fund tracker. Project and fund names come from their tables by id (small lookups).

const opp = schema.fundOpportunities;
export type OpportunityRow = typeof opp.$inferSelect;

const STAGE_ORDER = ["found", "applying", "applied", "approved", "rejected"];

/** Cards with owner, project and fund names, by stage then position (up to 4 queries). */
export async function loadOpportunities(db: Db, c: Context<AppEnv>, where: SQL | undefined, options: { archived?: boolean } = {}): Promise<FundOpportunity[]> {
  const rows = await db.select().from(opp).where(and(options.archived ? isNotNull(opp.deletedAt) : isNull(opp.deletedAt), where)).all();
  if (rows.length === 0) return [];
  const personIds = [...new Set(rows.flatMap((r) => [r.ownerId ?? "", ...(r.assigneeIds ?? [])]).filter(Boolean))];
  const refs = await loadPersonRefs(db, new URL(c.req.url).origin, personIds);
  const projectIds = [...new Set(rows.map((r) => r.projectId).filter((x): x is string => Boolean(x)))];
  const fundIds = [...new Set(rows.map((r) => r.fundId).filter((x): x is string => Boolean(x)))];
  const projects = projectIds.length ? await db.select({ id: schema.projects.id, name: schema.projects.name }).from(schema.projects).where(inArray(schema.projects.id, projectIds)).all() : [];
  const funds = fundIds.length ? await db.select({ id: schema.funds.id, name: schema.funds.name, code: schema.funds.code }).from(schema.funds).where(inArray(schema.funds.id, fundIds)).all() : [];
  return rows
    .map((r): FundOpportunity => ({
      id: r.id,
      title: r.title,
      funder: r.funder,
      type: r.type,
      entityId: r.entityScope as EntityId,
      amountPoisha: r.amountPoisha,
      currency: r.currency,
      closesOn: r.closesOn,
      link: r.link,
      owner: r.ownerId ? refOrPlaceholder(refs, r.ownerId) : null,
      assignees: (r.assigneeIds ?? []).map((id) => refOrPlaceholder(refs, id)),
      project: projects.find((p) => p.id === r.projectId) ?? null,
      notes: r.notes,
      stage: r.stage,
      position: r.position,
      appliedOn: r.appliedOn,
      decidedAt: r.decidedAt ? new Date(r.decidedAt).toISOString() : null,
      rejectionReason: r.rejectionReason,
      fund: funds.find((f) => f.id === r.fundId) ?? null,
      createdAt: new Date(r.createdAt).toISOString(),
      ...(options.archived ? { archivedAt: r.deletedAt ? new Date(r.deletedAt).toISOString() : null } : {}),
    }))
    .sort((a, b) =>
      options.archived
        ? (b.archivedAt ?? "").localeCompare(a.archivedAt ?? "")
        : STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage) || a.position - b.position,
    );
}

export async function loadOpportunity(db: Db, c: Context<AppEnv>, id: string): Promise<FundOpportunity | undefined> {
  return (await loadOpportunities(db, c, eq(opp.id, id)))[0];
}

/** Positions of the other cards in a lane (one query). */
export async function lanePositions(db: Db, stage: OpportunityRow["stage"], except?: string): Promise<number[]> {
  const rows = await db.select({ id: opp.id, position: opp.position }).from(opp).where(and(eq(opp.stage, stage), isNull(opp.deletedAt))).all();
  return rows.filter((r) => r.id !== except).map((r) => r.position);
}

/** A card's fields for its history rows. */
export function snapshot(r: Partial<OpportunityRow>) {
  return {
    title: r.title,
    funder: r.funder,
    type: r.type,
    entityScope: r.entityScope,
    amountPoisha: r.amountPoisha,
    currency: r.currency,
    closesOn: r.closesOn,
    link: r.link,
    ownerId: r.ownerId,
    assigneeIds: r.assigneeIds ?? [],
    projectId: r.projectId,
    notes: r.notes,
    stage: r.stage,
  };
}
