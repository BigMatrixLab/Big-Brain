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
  ProjectSpending,
} from "@big-brain/types";
import { requestCategoryOf, spendingByProject } from "@big-brain/shared";
import { and, asc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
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

/**
 * Funds with heads and totals (2 queries). With `details` it also reads the PI, assistants and
 * project (up to 3 more); without it those come back empty, which the dashboard summary never shows.
 */
export async function buildFunds(db: Db, rows: readonly FundRow[], details?: { origin: string }): Promise<Fund[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const heads = await db.select().from(budgetHeads).where(inArray(budgetHeads.fundId, ids)).orderBy(asc(budgetHeads.id)).all();
  const all = await sums(db, ids);
  const people = details ? await db.select().from(schema.fundPeople).where(inArray(schema.fundPeople.fundId, ids)).orderBy(asc(schema.fundPeople.position)).all() : [];
  const personIds = [...rows.map((f) => f.piUserId ?? ""), ...people.map((p) => p.userId)].filter(Boolean);
  const refs = details && personIds.length ? await loadPersonRefs(db, details.origin, personIds) : new Map<string, PersonRef>();
  const projects = details && rows.some((f) => f.projectId) ? await loadProjects(db) : new Map<string, ProjectInfo>();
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
      status: f.status === "closed" ? "closed" : "active",
      code: f.code,
      project: projectRef(projects, f.projectId),
      pi: f.piUserId && details ? refOrPlaceholder(refs, f.piUserId) : null,
      piName: f.piUserId ? null : f.piName,
      assistants: people.filter((p) => p.fundId === f.id && p.role === "ra").map((p) => refOrPlaceholder(refs, p.userId)),
      assistantSalaries: Object.fromEntries(
        people.filter((p) => p.fundId === f.id && p.role === "ra" && p.monthlySalaryPoisha !== null).map((p) => [p.userId, Number(p.monthlySalaryPoisha)]),
      ),
      awardId: f.awardId,
      heads: heads
        .filter((h) => h.fundId === f.id)
        .map((h) => {
          const spent = own.filter((s) => s.direction === "expense" && s.headId === h.id).reduce((n, s) => n + s.total, 0);
          // A head with no allocation yet (null in databases set up before allocations were required) counts as 0, never null.
          const allocated = Number(h.allocatedPoisha ?? 0);
          return { id: h.id, fundId: h.fundId, name: h.name as BudgetHeadName, allocatedPoisha: allocated, spentPoisha: spent, remainingPoisha: allocated - spent };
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
      expenseNo: t.expenseNo,
      receiptRef: t.receiptRef,
      voidedAt: t.voidedAt ? new Date(t.voidedAt).toISOString() : null,
      voidedBy: t.voidedBy ? refOrPlaceholder(refs, t.voidedBy) : null,
      voidReason: t.voidReason,
    }))
    .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt));
}

export async function loadTransaction(db: Db, c: Context<AppEnv>, id: string): Promise<FinanceTransaction | undefined> {
  return (await loadTransactions(db, c, eq(txn.id, id)))[0];
}

/** "EXP-HT-007" from a fund code and a number. */
export function expenseNumber(code: string, n: number): string {
  return `EXP-${code}-${String(n).padStart(3, "0")}`;
}

/** Highest number already used in a fund's expense numbers (one query). 0 when none. */
async function lastExpenseNumber(db: Db, fundId: string): Promise<number> {
  const rows = await db.select({ no: txn.expenseNo }).from(txn).where(and(eq(txn.fundId, fundId), sql`${txn.expenseNo} is not null`)).all();
  return rows.reduce((max, r) => Math.max(max, Number(/(\d+)$/.exec(r.no ?? "")?.[1] ?? 0)), 0);
}

/** The next expense number for a fund, or null while the fund has no code. */
export async function nextExpenseNo(db: Db, fund: Pick<FundRow, "id" | "code">): Promise<string | null> {
  if (!fund.code) return null;
  return expenseNumber(fund.code, (await lastExpenseNumber(db, fund.id)) + 1);
}

/**
 * Numbers every expense of a fund that has no number yet, oldest first, after the last one used.
 * Returns UPDATE statements for the caller's batch, 30 rows each so every statement stays under
 * D1's 100 bound parameters. Empty when there is nothing to number (2 queries).
 */
export async function numberMissingExpenses(db: Db, fundId: string, code: string): Promise<BatchItem<"sqlite">[]> {
  const missing = await db
    .select({ id: txn.id })
    .from(txn)
    .where(and(eq(txn.fundId, fundId), eq(txn.direction, "expense"), isNull(txn.expenseNo)))
    .orderBy(asc(txn.createdAt), asc(txn.id))
    .all();
  const start = await lastExpenseNumber(db, fundId);
  const numbered = missing.map((m, i) => ({ id: m.id, no: expenseNumber(code, start + i + 1) }));
  const out: BatchItem<"sqlite">[] = [];
  for (let i = 0; i < numbered.length; i += 30) {
    const chunk = numbered.slice(i, i + 30);
    const cases = sql.join(chunk.map((m) => sql`when ${m.id} then ${m.no}`), sql` `);
    out.push(db.update(txn).set({ expenseNo: sql`case ${txn.id} ${cases} end` }).where(inArray(txn.id, chunk.map((m) => m.id))));
  }
  return out;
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
    projectOther: r.projectId ? null : r.projectOther,
    category: requestCategoryOf(r.category, r.suggestedHead),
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

/** Expenses per project and sheet category for the given funds (one grouped query plus project names). */
export async function buildProjectSpending(db: Db, fundIds: readonly string[]): Promise<ProjectSpending[]> {
  if (fundIds.length === 0) return [];
  const rows = await db
    .select({ projectId: txn.projectId, head: budgetHeads.name, total: sql<number>`coalesce(sum(${txn.amountPoisha}), 0)` })
    .from(txn)
    .leftJoin(budgetHeads, eq(budgetHeads.id, txn.budgetHeadId))
    .where(and(isNull(txn.voidedAt), eq(txn.direction, "expense"), inArray(txn.fundId, [...fundIds])))
    .groupBy(txn.projectId, budgetHeads.name)
    .all();
  const projects = await loadProjects(db);
  return spendingByProject(
    rows.map((r) => ({ projectId: r.projectId, head: r.head, amountPoisha: Number(r.total) })),
    (id) => projectRef(projects, id),
  );
}

/** An audited read: Superadmin views of fund or request data (finance.record_viewed). Runs on its own. */
export async function auditView(db: Db, c: Context<AppEnv>, viewer: Viewer, target: { type: "fund" | "expense" | "month"; id: string; label: string }, details: string): Promise<void> {
  await auditInsert(db, c, { actorId: viewer.id, action: "finance.record_viewed", target, details });
}
