import { schema, type Db } from "@big-brain/db";
import type { DashboardEntityFilter, DashboardExpenseRequest, DashboardFund, EntityId, MonthKey } from "@big-brain/types";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { buildFunds, loadFundRows, loadProjects, projectRef } from "./queries";
import { monthOfDay, shiftMonth, todayDhaka } from "./rules";
import { salaryOn } from "./routes-salary";

export { createFundStatements, fundById, type FundBody } from "./routes-fund-edit";

/*
 * Exported services of the finance module, used by documents (prefill) and dashboards.
 * Owned and implemented by the finance module; signatures are a contract.
 */

/** A person's current fixed monthly salary in poisha, or null when none is set. Never log it. */
export async function currentMonthlySalaryPoisha(db: Db, userId: string): Promise<number | null> {
  return salaryOn(db, userId, todayDhaka());
}

const KIND_LABEL = { grant: "Grant", investment: "Investment", client: "Client payment", internal: "Internal" } as const;

/** Latest month that is closed with every month since the first activity closed too, or null. */
export async function closedThroughMonth(db: Db): Promise<MonthKey | null> {
  const months = await db.select({ month: schema.financeMonths.month, status: schema.financeMonths.status }).from(schema.financeMonths).orderBy(asc(schema.financeMonths.month)).all();
  const first = await db.select({ day: schema.transactions.occurredOn }).from(schema.transactions).orderBy(asc(schema.transactions.occurredOn)).limit(1).get();
  const closed = new Set(months.filter((m) => m.status === "closed").map((m) => m.month));
  const starts = [first ? monthOfDay(first.day) : null, ...months.map((m) => m.month)].filter((m): m is MonthKey => m !== null).sort();
  const earliest = starts[0];
  if (!earliest) return null;
  let through: MonthKey | null = null;
  for (let m = earliest, guard = 0; closed.has(m) && guard < 600; m = shiftMonth(m, 1), guard++) through = m;
  return through;
}

/**
 * Funds with budget heads and totals for the Superadmin dashboard (the `finance` field of
 * EntityDashboard). `entity` filters like the dashboard toolbar; "all" or undefined lists every fund.
 * 5 queries. The caller checks that the viewer is a Superadmin.
 */
export async function financeSummary(db: Db, entity?: DashboardEntityFilter): Promise<{ funds: DashboardFund[] }> {
  const funds = await buildFunds(db, await loadFundRows(db, entity));
  const closedThrough = await closedThroughMonth(db);
  return {
    funds: funds.map((f) => ({
      id: f.id,
      name: f.name,
      entityId: f.entityId,
      kind: KIND_LABEL[f.type],
      totalPoisha: f.totalPoisha,
      spentPoisha: f.spentPoisha,
      heads: f.heads.map((h) => ({ id: h.id, name: h.name, allocatedPoisha: h.allocatedPoisha, spentPoisha: h.spentPoisha })),
      closedThrough,
    })),
  };
}

/**
 * Expense requests waiting for a Superadmin: how many, their total, and the `limit` oldest
 * (oldest first) in the dashboard shape. `origin` is the API origin for avatar URLs
 * (apiOrigin(c)). 4 queries. The caller checks that the viewer is a Superadmin.
 */
export async function pendingApprovals(db: Db, limit: number, origin = "", entity?: DashboardEntityFilter): Promise<{ count: number; totalPoisha: number; waiting: DashboardExpenseRequest[] }> {
  const req = schema.expenseRequests;
  const where = and(eq(req.status, "pending"), isNull(req.deletedAt), entity && entity !== "all" ? eq(req.entityId, entity) : undefined);
  const totals = await db.select({ count: sql<number>`count(*)`, total: sql<number>`coalesce(sum(${req.amountPoisha}), 0)` }).from(req).where(where).get();
  const rows = await db.select().from(req).where(where).orderBy(asc(req.submittedAt)).limit(Math.max(0, limit)).all();
  const refs = await loadPersonRefs(db, origin, rows.map((r) => r.requesterId));
  const projects = rows.some((r) => r.projectId) ? await loadProjects(db) : new Map();
  return {
    count: Number(totals?.count ?? 0),
    totalPoisha: Number(totals?.total ?? 0),
    waiting: rows.map((r) => {
      const project = projectRef(projects, r.projectId);
      return {
        id: r.id,
        reference: r.reference,
        purpose: r.purpose,
        amountPoisha: r.amountPoisha,
        requester: refOrPlaceholder(refs, r.requesterId),
        submittedAt: new Date(r.submittedAt).toISOString(),
        ...(project ? { project } : {}),
        entityId: r.entityId as EntityId,
      };
    }),
  };
}

export { decideExpenseItems, memberAccountOf, pendingExpenseRequestsOf, personMoney } from "./person";
export { auditProjectMoneyView, expenseRequestsForProject, fundIdsByProject, fundsForProject } from "./project";

export { searchFunds } from "./search";

export { historyForPerson as financeHistoryForPerson, historyForProject as financeHistoryForProject } from "./timeline";
