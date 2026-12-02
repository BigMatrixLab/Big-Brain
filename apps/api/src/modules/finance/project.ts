import { schema, type Db } from "@big-brain/db";
import type { ExpenseRequest, Fund } from "@big-brain/types";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Context } from "hono";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { auditView, buildFunds, loadRequests } from "./queries";

/*
 * Exported services of the finance module for the project hub (Money tab). Superadmin only:
 * callers check the level. Totals are SQL sums over counting transactions, never stored.
 */

/** Ids of the funds that pay for each project (funds.project_id), as a map (1 query). */
export async function fundIdsByProject(db: Db, projectIds: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (projectIds.length === 0) return out;
  const rows = await db
    .select({ id: schema.funds.id, projectId: schema.funds.projectId })
    .from(schema.funds)
    .where(inArray(schema.funds.projectId, [...projectIds]))
    .orderBy(asc(schema.funds.createdAt), asc(schema.funds.id))
    .all();
  for (const r of rows) if (r.projectId) out.set(r.projectId, [...(out.get(r.projectId) ?? []), r.id]);
  return out;
}

/** Funds that pay for a project, with budget heads and totals (3 queries). */
export async function fundsForProject(db: Db, projectId: string): Promise<Fund[]> {
  const rows = await db.select().from(schema.funds).where(eq(schema.funds.projectId, projectId)).orderBy(asc(schema.funds.createdAt), asc(schema.funds.id)).all();
  return buildFunds(db, rows);
}

/** A project's expense requests, newest first, withdrawn ones left out (3 queries). */
export async function expenseRequestsForProject(c: Context<AppEnv>, db: Db, projectId: string): Promise<ExpenseRequest[]> {
  const req = schema.expenseRequests;
  const rows = await loadRequests(db, c, and(eq(req.projectId, projectId), isNull(req.deletedAt)));
  return rows.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt) || b.reference.localeCompare(a.reference));
}

/** Records that a Superadmin opened a project's Money tab (finance.record_viewed). Runs on its own. */
export async function auditProjectMoneyView(db: Db, c: Context<AppEnv>, viewer: Viewer, project: { id: string; name: string }): Promise<void> {
  await auditView(db, c, viewer, { type: "fund", id: `project:${project.id}`, label: project.name }, `Viewed the money of project ${project.name}.`);
}
