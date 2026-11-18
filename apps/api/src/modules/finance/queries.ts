import { schema, type Db } from "@big-brain/db";
import type {
  BudgetHeadName,
  EntityId,
  ExpenseRequest,
  FinanceEntityFilter,
  FinanceFile,
  FinanceMonth,
  FinanceTransaction,
  Fund,
  MonthKey,
  PersonRef,
} from "@big-brain/types";
import { and, asc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import type { Context } from "hono";
import { auditInsert } from "../../common/audit";
import type { AppEnv } from "../../env";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import type { Viewer } from "../../common/session";

/* Shared readers and mappers for the finance routes. Totals are SQL sums over non-voided rows. */

export type FundRow = typeof schema.funds.$inferSelect;
export type TransactionRow = typeof schema.transactions.$inferSelect;
export type RequestRow = typeof schema.expenseRequests.$inferSelect;

const { transactions: txn, budgetHeads, files, funds, expenseRequests: req } = schema;

export const SUPERADMIN_ONLY = "Finance records are limited to Superadmins. You can see your own requests and salary.";

export interface ProjectInfo {
  id: string;
  name: string;
  entityScope: string;
}

/** Projects by id (a small table, one query). */
export async function loadProjects(db: Db): Promise<Map<string, ProjectInfo>> {
  const rows = await db.select({ id: schema.projects.id, name: schema.projects.name, entityScope: schema.projects.entityScope }).from(schema.projects).all();
  return new Map(rows.map((r) => [r.id, r]));
}

export function projectRef(projects: Map<string, ProjectInfo>, id: string | null): { id: string; name: string } | null {
  if (!id) return null;
  const p = projects.get(id);
  return p ? { id: p.id, name: p.name } : null;
}

export function matchesEntity(entityId: string, entity: FinanceEntityFilter | undefined): boolean {
  return !entity || entity === "all" || entity === entityId;
}

export async function loadFundRows(db: Db, entity?: FinanceEntityFilter): Promise<FundRow[]> {
  const rows = await db.select().from(funds).orderBy(asc(funds.createdAt), asc(funds.id)).all();
  return rows.filter((f) => matchesEntity(f.entityScope, entity));
}

export async function requireFundRow(db: Db, id: string, notFound: (what: string) => never): Promise<FundRow> {
  const row = await db.select().from(funds).where(eq(funds.id, id)).get();
  return row ?? notFound("That fund");
}

interface Sum {
  fundId: string;
  headId: string | null;
  direction: "income" | "expense";
  total: number;
}

/** Group sums of counting (not voided) transactions: one query for every fund. */
async function sums(db: Db, fundIds?: readonly string[]): Promise<Sum[]> {
  const where = fundIds ? and(isNull(txn.voidedAt), inArray(txn.fundId, [...fundIds])) : isNull(txn.voidedAt);
  const rows = await db
    .select({ fundId: txn.fundId, headId: txn.budgetHeadId, direction: txn.direction, total: sql<number>`coalesce(sum(${txn.amountPoisha}), 0)` })
    .from(txn)
    .where(where)
    .groupBy(txn.fundId, txn.budgetHeadId, txn.direction)
    .all();
  return rows.map((r) => ({ ...r, total: Number(r.total) }));
}

/** Funds with heads and totals (2 queries). */
export async function buildFunds(db: Db, rows: readonly FundRow[]): Promise<Fund[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const heads = await db.select().from(budgetHeads).where(inArray(budgetHeads.fundId, ids)).orderBy(asc(budgetHeads.id)).all();
  const all = await sums(db, ids);
  return rows.map((f) => {
    const own = all.filter((s) => s.fundId === f.id);
    const receivedPoisha = own.filter((s) => s.direction === "income").reduce((n, s) => n + s.total, 0);
    const spentPoisha = own.filter((s) => s.direction === "expense").reduce((n, s) => n + s.total, 0);
    return {
      id: f.id,
      name: f.name,
      type: f.type,
      source: f.source,
      entityId: f.entityScope as EntityId,
      totalPoisha: f.totalPoisha,
      startsOn: f.startsOn,
      endsOn: f.endsOn,
      receivedPoisha,
      spentPoisha,
      balancePoisha: receivedPoisha - spentPoisha,
      heads: heads
        .filter((h) => h.fundId === f.id)
        .map((h) => {
          const spent = own.filter((s) => s.direction === "expense" && s.headId === h.id).reduce((n, s) => n + s.total, 0);
          return { id: h.id, fundId: h.fundId, name: h.name as BudgetHeadName, allocatedPoisha: h.allocatedPoisha, spentPoisha: spent, remainingPoisha: h.allocatedPoisha - spent };
        }),
    };
  });
}

function toFinanceFile(fileId: string | null, name: string | null, sizeBytes: number | null, contentType: string | null): FinanceFile | null {
  return name ? { name, sizeBytes: sizeBytes ?? 0, contentType: contentType ?? "application/octet-stream", ...(fileId ? { fileId } : {}) } : null;
}

/** Transactions with receipts, head names, people and projects (a join plus 2 lookups). */
export async function loadTransactions(db: Db, c: Context<AppEnv>, where: SQL | undefined): Promise<FinanceTransaction[]> {
  const rows = await db
    .select({ t: txn, head: budgetHeads.name, fileId: files.id, fileName: files.filename, fileSize: files.sizeBytes, fileType: files.contentType })
    .from(txn)
    .leftJoin(budgetHeads, eq(budgetHeads.id, txn.budgetHeadId))
    .leftJoin(files, eq(files.id, txn.receiptFileId))
    .where(where)
    .all();
  const origin = new URL(c.req.url).origin;
  const refs = await loadPersonRefs(db, origin, rows.flatMap((r) => [r.t.enteredBy, r.t.voidedBy ?? ""]));
  const projects = await loadProjects(db);
  return rows
    .map(({ t, head, fileId, fileName, fileSize, fileType }): FinanceTransaction => ({
      id: t.id,
      fundId: t.fundId,
      direction: t.direction,
      occurredOn: t.occurredOn,
      budgetHeadId: t.budgetHeadId,
      budgetHeadName: (head as BudgetHeadName | null) ?? null,
      description: t.description,
      counterparty: t.counterparty,
      amountPoisha: t.amountPoisha,
      project: projectRef(projects, t.projectId),
      receipt: toFinanceFile(fileId, fileName, fileSize, fileType),
      createdBy: refOrPlaceholder(refs, t.enteredBy),
      createdAt: new Date(t.createdAt).toISOString(),
      expenseRequestId: t.expenseRequestId,
      voidedAt: t.voidedAt ? new Date(t.voidedAt).toISOString() : null,
      voidedBy: t.voidedBy ? refOrPlaceholder(refs, t.voidedBy) : null,
      voidReason: t.voidReason,
    }))
    .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt));
}

export async function loadTransaction(db: Db, c: Context<AppEnv>, id: string): Promise<FinanceTransaction | undefined> {
  return (await loadTransactions(db, c, eq(txn.id, id)))[0];
}

/** Months that are closed. */
export async function closedMonthKeys(db: Db): Promise<MonthKey[]> {
  const rows = await db.select({ month: schema.financeMonths.month }).from(schema.financeMonths).where(eq(schema.financeMonths.status, "closed")).all();
  return rows.map((r) => r.month);
}

/** The listed months with income, expense and status. Reads month rows, sums and names (3 queries). */
export async function buildMonths(db: Db, c: Context<AppEnv>, months: readonly MonthKey[], current: MonthKey, fundIds?: readonly string[]): Promise<FinanceMonth[]> {
  const first = months[0] ?? current;
  const rows = await db.select().from(schema.financeMonths).all();
  const sumRows =
    fundIds && fundIds.length === 0
      ? []
      : await db
          .select({ month: sql<string>`substr(${txn.occurredOn}, 1, 7)`, direction: txn.direction, total: sql<number>`coalesce(sum(${txn.amountPoisha}), 0)` })
          .from(txn)
          .where(and(isNull(txn.voidedAt), sql`${txn.occurredOn} >= ${`${first}-01`}`, fundIds ? inArray(txn.fundId, [...fundIds]) : undefined))
          .groupBy(sql`substr(${txn.occurredOn}, 1, 7)`, txn.direction)
          .all();
  const origin = new URL(c.req.url).origin;
  const refs = await loadPersonRefs(db, origin, rows.flatMap((r) => [r.closedBy ?? "", r.reopenedBy ?? ""]));
  const total = (m: MonthKey, d: "income" | "expense") => sumRows.filter((s) => s.month === m && s.direction === d).reduce((n, s) => n + Number(s.total), 0);
  return months.map((month): FinanceMonth => {
    const row = rows.find((r) => r.month === month);
    const person = (id: string | null | undefined): PersonRef | null => (id ? refOrPlaceholder(refs, id) : null);
    return {
      month,
      status: row?.status === "closed" ? "closed" : "open",
      current: month >= current,
      incomePoisha: total(month, "income"),
      expensePoisha: total(month, "expense"),
      closedAt: row?.status === "closed" && row.closedAt ? new Date(row.closedAt).toISOString() : null,
      closedBy: row?.status === "closed" ? person(row.closedBy) : null,
      reopenedAt: row?.reopenedAt ? new Date(row.reopenedAt).toISOString() : null,
      reopenedBy: person(row?.reopenedBy),
      reopenReason: row?.reopenReason ?? null,
    };
  });
}

/** Expense requests with receipts, fund and head names, people and projects (a join plus 2 lookups). */
export async function loadRequests(db: Db, c: Context<AppEnv>, where: SQL | undefined): Promise<ExpenseRequest[]> {
  const rows = await db
    .select({ r: req, fundName: funds.name, headName: budgetHeads.name, fileId: files.id, fileName: files.filename, fileSize: files.sizeBytes, fileType: files.contentType })
    .from(req)
    .leftJoin(funds, eq(funds.id, req.fundId))
    .leftJoin(budgetHeads, eq(budgetHeads.id, req.budgetHeadId))
    .leftJoin(files, eq(files.id, req.receiptFileId))
    .where(where)
    .all();
  const origin = new URL(c.req.url).origin;
  const refs = await loadPersonRefs(db, origin, rows.flatMap((x) => [x.r.requesterId, x.r.decidedBy ?? ""]));
  const projects = await loadProjects(db);
  return rows.map(({ r, fundName, headName, fileId, fileName, fileSize, fileType }): ExpenseRequest => ({
    id: r.id,
    reference: r.reference,
    purpose: r.purpose,
    amountPoisha: r.amountPoisha,
    expenseDate: r.spentOn,
    submittedAt: new Date(r.submittedAt).toISOString(),
    requester: refOrPlaceholder(refs, r.requesterId),
    entityId: r.entityId as EntityId,
    project: projectRef(projects, r.projectId),
    suggestedHead: (r.suggestedHead as BudgetHeadName | null) ?? null,
    receipt: toFinanceFile(fileId, fileName, fileSize, fileType) ?? { name: "receipt", sizeBytes: 0, contentType: "application/octet-stream" },
    status: r.status,
    decidedBy: r.decidedBy ? refOrPlaceholder(refs, r.decidedBy) : null,
    decidedAt: r.decidedAt ? new Date(r.decidedAt).toISOString() : null,
    rejectionReason: r.rejectionReason,
    paidAt: r.paidAt ? new Date(r.paidAt).toISOString() : null,
    paidFrom: r.fundId && r.budgetHeadId && fundName && headName ? { fundId: r.fundId, fundName, budgetHeadId: r.budgetHeadId, budgetHeadName: headName as BudgetHeadName } : null,
    transactionId: r.transactionId,
  }));
}

/** An audited read: Superadmin views of fund or request data (finance.record_viewed). Runs on its own. */
export async function auditView(db: Db, c: Context<AppEnv>, viewer: Viewer, target: { type: "fund" | "expense" | "month"; id: string; label: string }, details: string): Promise<void> {
  await auditInsert(db, c, { actorId: viewer.id, action: "finance.record_viewed", target, details });
}
