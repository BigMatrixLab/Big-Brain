import { schema, type Db } from "@big-brain/db";
import { fundTypeOfOpportunity, positionAt } from "@big-brain/shared";
import { approveFundOpportunityInput, fundOpportunityInput, fundOpportunityQuery, moveFundOpportunityInput } from "@big-brain/validation";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { conflict, invalid, notFound } from "../../common/errors";
import { kickDispatcher } from "../../common/notify";
import type { Viewer } from "../../common/session";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { createFundStatements } from "../finance/service";
import { todayDhaka } from "../finance/rules";
import { opensTracker, requireApprover, requireTracker } from "./access";
import { fundCallAssignedItems } from "./notify";
import { lanePositions, loadOpportunities, loadOpportunity, snapshot, type OpportunityRow } from "./queries";

// Fund tracker (docs/07-api, "Fund tracker"). Superadmins and the people they give it to (access.ts), checked on
// every route; approving stays with Superadmins.
// Every change writes a history row in the same batch; approving opens a fund and is audited.
export const routes = new Hono<AppEnv>();

const opp = schema.fundOpportunities;

type Body = ReturnType<typeof fundOpportunityInput.parse>;

/** The assignees as saved: unique, without the owner (who is listed apart). */
function assigneeList(input: Body): string[] | undefined {
  if (!input.assigneeIds) return undefined;
  return [...new Set(input.assigneeIds)].filter((id) => id !== input.ownerId);
}

/** Refuses an owner or assignee who is not an active person and a project that does not exist (up to 3 queries). */
async function checkRefs(db: Db, input: Body): Promise<void> {
  if (input.ownerId) {
    const owner = await db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.id, input.ownerId), eq(schema.users.status, "active"))).get();
    if (!owner) invalid("Pick the owner from the people list.", { ownerId: "not_found" });
  }
  const assignees = assigneeList(input);
  if (assignees?.length) {
    const found = await db.select({ id: schema.users.id }).from(schema.users).where(and(inArray(schema.users.id, assignees), eq(schema.users.status, "active"))).all();
    if (found.length !== assignees.length) invalid("Pick the assignees from the people list.", { assigneeIds: "not_found" });
  }
  if (input.projectId) {
    const project = await db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, input.projectId)).get();
    if (!project) invalid("Pick a project from the list.", { projectId: "not_found" });
  }
}

function columns(input: Body) {
  const assignees = assigneeList(input);
  return {
    // Left out on edit: the saved list stays as it is.
    ...(assignees !== undefined ? { assigneeIds: assignees } : {}),
    title: input.title,
    funder: input.funder,
    type: input.type,
    entityScope: input.entityId,
    amountPoisha: input.amountPoisha,
    currency: input.currency ?? "BDT",
    closesOn: input.closesOn ?? null,
    link: input.link?.trim() || null,
    ownerId: input.ownerId ?? null,
    projectId: input.projectId ?? null,
    notes: input.notes?.trim() || null,
  };
}

export async function liveRow(db: Db, id: string): Promise<OpportunityRow> {
  const row = await db.select().from(opp).where(and(eq(opp.id, id), isNull(opp.deletedAt))).get();
  return row ?? notFound("That funding call");
}

export type HistoryAction = "created" | "edited" | "moved" | "approved" | "archived" | "restored" | "file_added" | "file_removed";

export function history(db: Db, viewer: Viewer, opportunityId: string, action: HistoryAction, oldValue: unknown, newValue: unknown, now: number) {
  return db.insert(schema.fundOpportunityHistory).values({ id: newId("foh", now), opportunityId, action, oldValue, newValue, changedBy: viewer.id, changedAt: now });
}

routes.get("/v1/fund-opportunities", async (c) => {
  requireTracker(c);
  const { entity, archived } = parseQuery(c, fundOpportunityQuery);
  return c.json(await loadOpportunities(c.var.db, c, entity && entity !== "all" ? eq(opp.entityScope, entity) : undefined, { archived: archived === "true" }));
});

routes.post("/v1/fund-opportunities", async (c) => {
  const viewer = requireTracker(c);
  const db = c.var.db;
  const input = await parseBody(c, fundOpportunityInput);
  await checkRefs(db, input);
  const stage = input.stage ?? "found";
  const now = Date.now();
  const id = newId("opp", now);
  const values = {
    id,
    ...columns(input),
    assigneeIds: assigneeList(input) ?? [],
    stage,
    position: positionAt(await lanePositions(db, stage), Number.MAX_SAFE_INTEGER),
    appliedOn: stage === "applied" ? todayDhaka() : null,
    decidedAt: stage === "rejected" ? now : null,
    createdAt: now,
    updatedAt: now,
    createdBy: viewer.id,
  };
  await db.batch([db.insert(opp).values(values), history(db, viewer, id, "created", null, snapshot(values), now)]);
  return c.json(await loadOpportunity(db, c, id));
});

routes.patch("/v1/fund-opportunities/:id", async (c) => {
  const viewer = requireTracker(c);
  const db = c.var.db;
  const old = await liveRow(db, c.req.param("id"));
  const input = await parseBody(c, fundOpportunityInput);
  await checkRefs(db, input);
  const now = Date.now();
  const next = columns(input);
  const newOwner =
    input.ownerId && input.ownerId !== old.ownerId
      ? await db.select({ level: schema.users.permissionLevel, access: schema.users.fundTrackerAccess }).from(schema.users).where(eq(schema.users.id, input.ownerId)).get()
      : undefined;
  const handed =
    input.ownerId && newOwner
      ? await fundCallAssignedItems(db, c.env, { toId: input.ownerId, canOpenTracker: opensTracker(newOwner.level, newOwner.access), calls: [{ id: old.id, title: input.title }], actor: viewer })
      : [];
  await db.batch([
    db.update(opp).set({ ...next, updatedAt: now }).where(eq(opp.id, old.id)),
    history(db, viewer, old.id, "edited", snapshot(old), snapshot({ ...old, ...next }), now),
    ...handed,
  ]);
  if (handed.length > 0) kickDispatcher(c.env, c.executionCtx);
  return c.json(await loadOpportunity(db, c, old.id));
});

routes.post("/v1/fund-opportunities/:id/move", async (c) => {
  const viewer = requireTracker(c);
  const db = c.var.db;
  const old = await liveRow(db, c.req.param("id"));
  if (old.stage === "approved") conflict("This call is approved and its fund is open. Close the fund in Finance instead.");
  const input = await parseBody(c, moveFundOpportunityInput);
  const now = Date.now();
  const rejecting = input.stage === "rejected" && old.stage !== "rejected";
  const set = {
    stage: input.stage,
    position: positionAt(await lanePositions(db, input.stage, old.id), input.index ?? Number.MAX_SAFE_INTEGER),
    appliedOn: input.stage === "applied" && !old.appliedOn ? todayDhaka() : old.appliedOn,
    decidedAt: input.stage === "rejected" ? (rejecting ? now : old.decidedAt) : null,
    rejectionReason: input.stage === "rejected" ? (rejecting ? input.reason?.trim() || null : old.rejectionReason) : null,
    updatedAt: now,
  };
  await db.batch([
    db.update(opp).set(set).where(and(eq(opp.id, old.id), eq(opp.stage, old.stage))),
    history(db, viewer, old.id, "moved", { stage: old.stage, position: old.position }, { stage: set.stage, position: set.position, reason: set.rejectionReason }, now),
  ]);
  return c.json(await loadOpportunity(db, c, old.id));
});

routes.post("/v1/fund-opportunities/:id/approve", async (c) => {
  const viewer = requireApprover(c);
  const db = c.var.db;
  const old = await liveRow(db, c.req.param("id"));
  if (old.stage === "approved") conflict("This call is already approved.");
  const input = await parseBody(c, approveFundOpportunityInput);
  const name = input.name?.trim() || old.title;
  // The fund and the card change in one batch: both happen or neither does.
  const { id: fundId, batch } = await createFundStatements(
    db,
    c,
    viewer,
    {
      name,
      type: fundTypeOfOpportunity(old.type),
      source: old.funder,
      entityId: old.entityScope as "solutions" | "lab",
      totalPoisha: input.totalPoisha,
      startsOn: input.startsOn,
      endsOn: input.endsOn,
      code: input.code ?? null,
      projectId: old.projectId,
    },
    { action: "finance.opportunity_approved", details: `Approved the funding call ${old.title} and opened the fund ${name}.` },
  );
  const now = Date.now();
  batch.push(
    db
      .update(opp)
      .set({ stage: "approved", position: positionAt(await lanePositions(db, "approved", old.id), 0), fundId, decidedAt: now, appliedOn: old.appliedOn ?? todayDhaka(), rejectionReason: null, updatedAt: now })
      .where(and(eq(opp.id, old.id), eq(opp.stage, old.stage))),
    history(db, viewer, old.id, "approved", { stage: old.stage }, { stage: "approved", fundId, totalPoisha: input.totalPoisha }, now),
  );
  await db.batch(batch as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  return c.json(await loadOpportunity(db, c, old.id));
});

routes.delete("/v1/fund-opportunities/:id", async (c) => {
  const viewer = requireTracker(c);
  const db = c.var.db;
  const old = await liveRow(db, c.req.param("id"));
  const now = Date.now();
  await db.batch([db.update(opp).set({ deletedAt: now, deletedBy: viewer.id }).where(eq(opp.id, old.id)), history(db, viewer, old.id, "archived", null, null, now)]);
  return c.body(null, 204);
});

routes.post("/v1/fund-opportunities/:id/restore", async (c) => {
  const viewer = requireTracker(c);
  const db = c.var.db;
  const row = await db.select().from(opp).where(eq(opp.id, c.req.param("id"))).get();
  if (!row) notFound("That funding call");
  if (row.deletedAt) {
    const now = Date.now();
    await db.batch([db.update(opp).set({ deletedAt: null, deletedBy: null }).where(eq(opp.id, row.id)), history(db, viewer, row.id, "restored", null, null, now)]);
  }
  return c.json(await loadOpportunity(db, c, row.id));
});
