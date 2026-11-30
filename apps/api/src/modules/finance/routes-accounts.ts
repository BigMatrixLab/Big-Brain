import { schema, type Db } from "@big-brain/db";
import { expenseAccounts } from "@big-brain/shared";
import type { ExpenseAccount } from "@big-brain/types";
import { expenseAccountQuery } from "@big-brain/validation";
import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import type { Context } from "hono";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { requireLevel, requireViewer } from "../../common/session";
import { parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { auditView, loadProjects, projectRef } from "./queries";

// Member expense accounts (docs/07-api, "Finance"): money owed to people for approved requests,
// per project. Kept apart from salary. total = approved + paid, due = approved and not paid.
export const routes = new Hono<AppEnv>();

const req = schema.expenseRequests;

/** Sums approved and paid requests per person, project and status (one grouped query plus names). */
export async function buildAccount(db: Db, c: Context<AppEnv>, where: SQL | undefined): Promise<ExpenseAccount> {
  const groups = await db
    .select({ requesterId: req.requesterId, projectId: req.projectId, status: req.status, total: sql<number>`coalesce(sum(${req.amountPoisha}), 0)`, count: sql<number>`count(*)` })
    .from(req)
    .where(and(isNull(req.deletedAt), inArray(req.status, ["approved", "paid"]), where))
    .groupBy(req.requesterId, req.projectId, req.status)
    .all();
  const refs = await loadPersonRefs(db, new URL(c.req.url).origin, groups.map((g) => g.requesterId));
  const projects = await loadProjects(db);
  const { rows, totals } = expenseAccounts(
    groups.map((g) => ({
      person: refOrPlaceholder(refs, g.requesterId),
      project: projectRef(projects, g.projectId),
      status: g.status,
      amountPoisha: Number(g.total),
      count: Number(g.count),
    })),
  );
  return { rows, totalPoisha: totals.totalPoisha, paidPoisha: totals.paidPoisha, duePoisha: totals.duePoisha };
}

routes.get("/v1/me/expense-account", async (c) => {
  const viewer = requireViewer(c);
  return c.json(await buildAccount(c.var.db, c, eq(req.requesterId, viewer.id)));
});

routes.get("/v1/expense-accounts", async (c) => {
  const viewer = requireLevel(c, "superadmin", "Only Superadmins can see everyone's expense accounts.");
  const query = parseQuery(c, expenseAccountQuery);
  const where: SQL[] = [];
  if (query.entity && query.entity !== "all") where.push(eq(req.entityId, query.entity));
  if (query.project === "other") where.push(isNull(req.projectId));
  else if (query.project) where.push(eq(req.projectId, query.project));
  const db = c.var.db;
  const body = await buildAccount(db, c, where.length ? and(...where) : undefined);
  await auditView(db, c, viewer, { type: "expense", id: "accounts", label: "Expense accounts" }, "Viewed the member expense accounts.");
  return c.json(body);
});
