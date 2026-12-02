import type { BudgetHeadName, DayKey, EntityId, ExpenseAccount, ExpenseRequest, ExpenseRequestFormOptions, ExpenseRequestStatus, FinanceBudgetHead, FinanceEntityFilter, FinanceMonth, FinanceOverview, FinanceTransaction, Fund, MonthKey, SalaryLine, SalaryMonth, TransactionInput } from "@big-brain/types";
import { dhakaDayKey, expenseAccounts, REQUEST_CATEGORIES, spendingByProject } from "@big-brain/shared";
import { people, personRef, projectSeeds } from "../mock/fixtures";
import { conflict, hasLevel, invalid, notFound, requireLevel, viewer } from "../mock/transport";
import { type RequestAction, STATUS_WORD, closedThroughOf, fundTotals, headTotals, monthName, monthOfDay, nextRequestStatus, shiftMonth, sumPoisha } from "./finance-rules";
import { CURRENT_MONTH, type FundRowMock, type HeadRow, type MonthRow, type RequestRow, dayIn, lakh, latestAllowedDay, mockReceipt, projectRef, taka } from "./finance-mock-seeds";
import { addDays, db } from "./finance-mock-store";

export const SUPERADMIN_ONLY = "Finance records are limited to Superadmins. You can see your own requests and salary.";

export function closedMonths(): MonthKey[] {
  return db().months.filter((m) => m.status === "closed").map((m) => m.month);
}

export function refuseIfClosed(day: DayKey): void {
  const month = monthOfDay(day);
  if (closedMonths().includes(month)) conflict(`${monthName(month)} is closed. A Superadmin must reopen it before its numbers can change.`);
}

export function toHead(row: HeadRow): FinanceBudgetHead {
  return { ...row, ...headTotals(row, db().transactions) };
}

export function toFund(row: FundRowMock): Fund {
  const s = db();
  const { assistantIds, assistantSalaries, piUserId, projectId, ...rest } = row;
  return {
    ...rest,
    ...fundTotals(row.id, s.transactions),
    heads: s.heads.filter((h) => h.fundId === row.id).map(toHead),
    project: projectRef(projectId),
    pi: piUserId ? personRef(piUserId) : null,
    piName: piUserId ? null : row.piName,
    assistants: assistantIds.map((id) => personRef(id)),
    assistantSalaries: Object.fromEntries(assistantIds.filter((id) => assistantSalaries[id] !== undefined).map((id) => [id, assistantSalaries[id] as number])),
  };
}

/** "EXP-HT-007". */
export function expenseNumber(code: string, n: number): string {
  return `EXP-${code}-${String(n).padStart(3, "0")}`;
}

export function lastExpenseNumber(transactions: readonly FinanceTransaction[], fundId: string): number {
  return transactions.filter((t) => t.fundId === fundId && t.expenseNo).reduce((max, t) => Math.max(max, Number(/(\d+)$/.exec(t.expenseNo ?? "")?.[1] ?? 0)), 0);
}

/** Numbers every unnumbered expense of a fund, oldest first, after the last number used (same rule as the API). */
export function numberMissing(transactions: FinanceTransaction[], fundId: string, code: string): void {
  let n = lastExpenseNumber(transactions, fundId);
  const missing = transactions
    .filter((t) => t.fundId === fundId && t.direction === "expense" && !t.expenseNo)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  for (const t of missing) t.expenseNo = expenseNumber(code, ++n);
}

export function nextExpenseNo(fundId: string): string | null {
  const fund = db().funds.find((f) => f.id === fundId);
  return fund?.code ? expenseNumber(fund.code, lastExpenseNumber(db().transactions, fundId) + 1) : null;
}

export function fundRow(id: string) {
  return db().funds.find((f) => f.id === id) ?? notFound("That fund");
}

export function matchesEntity(entityId: EntityId, entity: FinanceEntityFilter | undefined): boolean {
  return !entity || entity === "all" || entity === entityId;
}

export function toMonth(row: MonthRow, fundIds: readonly string[]): FinanceMonth {
  const inMonth = db().transactions.filter((t) => fundIds.includes(t.fundId) && monthOfDay(t.occurredOn) === row.month);
  return {
    ...row,
    current: row.month >= CURRENT_MONTH,
    incomePoisha: sumPoisha(inMonth.filter((t) => t.direction === "income")),
    expensePoisha: sumPoisha(inMonth.filter((t) => t.direction === "expense")),
  };
}

export function validateTransaction(fundId: string, input: TransactionInput): HeadRow | null {
  if (!Number.isSafeInteger(input.amountPoisha) || input.amountPoisha <= 0) invalid("Enter an amount above zero.", { amountPoisha: "positive" });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.occurredOn)) invalid("Pick the date of the transaction.", { occurredOn: "required" });
  if (input.occurredOn > latestAllowedDay()) invalid("The date cannot be in the future.", { occurredOn: "future" });
  if (!input.description.trim()) invalid("Write what the money was for.", { description: "required" });
  if (input.direction === "income") return null;
  const head = db().heads.find((h) => h.id === input.budgetHeadId && h.fundId === fundId);
  if (!head) invalid("Pick a budget head for the expense.", { budgetHeadId: "required" });
  return head;
}

export function applyInput(t: FinanceTransaction, input: TransactionInput, head: HeadRow | null): void {
  t.direction = input.direction;
  t.occurredOn = input.occurredOn;
  t.budgetHeadId = head?.id ?? null;
  t.budgetHeadName = head?.name ?? null;
  t.description = input.description.trim();
  t.counterparty = input.counterparty?.trim() || null;
  t.amountPoisha = input.amountPoisha;
  t.project = projectRef(input.projectId);
  if (input.receiptRef !== undefined) t.receiptRef = input.receiptRef?.trim() || null;
  // Left out means "keep the receipt it has"; null removes it.
  if (input.receipt !== undefined) t.receipt = mockReceipt(input.receipt);
}

export function transactionRow(id: string): FinanceTransaction {
  return db().transactions.find((t) => t.id === id) ?? notFound("That transaction");
}

export function overviewFor(entity: FinanceEntityFilter = "all"): FinanceOverview {
  const s = db();
  const funds = s.funds.filter((f) => matchesEntity(f.entityId, entity)).map(toFund);
  const fundIds = funds.map((f) => f.id);
  const months = s.months.map((m) => toMonth(m, fundIds));
  const received = funds.reduce((n, f) => n + f.receivedPoisha, 0);
  const spent = funds.reduce((n, f) => n + f.spentPoisha, 0);
  const pending = s.requests.filter((r) => !r.withdrawnAt && r.status === "pending" && matchesEntity(r.entityId, entity));
  const byHead = new Map<BudgetHeadName, { name: BudgetHeadName; spentPoisha: number; allocatedPoisha: number }>();
  for (const head of funds.flatMap((f) => f.heads)) {
    const entry = byHead.get(head.name) ?? { name: head.name, spentPoisha: 0, allocatedPoisha: 0 };
    entry.spentPoisha += head.spentPoisha;
    entry.allocatedPoisha += head.allocatedPoisha;
    byHead.set(head.name, entry);
  }
  const monthSpend = (month: MonthKey) => months.find((m) => m.month === month)?.expensePoisha ?? 0;
  return {
    entity,
    receivedPoisha: received,
    spentPoisha: spent,
    balancePoisha: received - spent,
    spentThisMonthPoisha: monthSpend(CURRENT_MONTH),
    spentLastMonthPoisha: monthSpend(shiftMonth(CURRENT_MONTH, -1)),
    pendingRequests: pending.length,
    pendingRequestsPoisha: pending.reduce((n, r) => n + r.amountPoisha, 0),
    funds,
    months,
    byHead: [...byHead.values()],
    byProject: spendingByProject(
      s.transactions
        .filter((t) => fundIds.includes(t.fundId) && t.direction === "expense" && !t.voidedAt)
        .map((t) => ({ projectId: t.project?.id ?? null, head: t.budgetHeadName, amountPoisha: t.amountPoisha })),
      projectRef,
    ),
    closedThrough: closedThroughOf(months),
  };
}

export function emptyOverview(entity: FinanceEntityFilter = "all"): FinanceOverview {
  // No funds, but months keep their real status so close and reopen still make sense.
  const months = db().months.map((m) => toMonth(m, []));
  return { entity, receivedPoisha: 0, spentPoisha: 0, balancePoisha: 0, spentThisMonthPoisha: 0, spentLastMonthPoisha: 0, pendingRequests: 0, pendingRequestsPoisha: 0, funds: [], months, byHead: [], byProject: [], closedThrough: closedThroughOf(months) };
}

export function publicRequest(row: RequestRow): ExpenseRequest {
  const { withdrawnAt: _withdrawnAt, ...rest } = row;
  return rest;
}

export const STATUS_RANK: Record<ExpenseRequestStatus, number> = { pending: 0, approved: 1, rejected: 2, paid: 3 };

export function requestRow(id: string): RequestRow {
  const row = db().requests.find((r) => r.id === id && !r.withdrawnAt);
  if (!row) notFound("That expense request");
  return row;
}

export function decidableRow(id: string, action: RequestAction): RequestRow {
  requireLevel("superadmin", "Only Superadmins can decide on expense requests.");
  const row = requestRow(id);
  if (!nextRequestStatus(row.status, action)) conflict(`${row.reference} is already ${STATUS_WORD[row.status]}. Reload to see its latest status.`);
  return row;
}

export function formOptionsFor(): ExpenseRequestFormOptions {
  const who = viewer();
  const active = projectSeeds.filter((p) => !("archived" in p && p.archived));
  const mine = hasLevel("admin", who) ? active : active.filter((p) => (p.memberIds as readonly string[]).includes(who.id));
  return {
    projects: mine.map((p) => ({ id: p.id, name: p.name, entityId: p.entityId as EntityId })),
    categories: [...REQUEST_CATEGORIES],
    heads: ["Travel", "Equipment", "Software", "Office", "Field work"],
  };
}

/** Member expense accounts from the store, optionally narrowed (same rules as the API). */
export function accountFor(keep: (r: RequestRow) => boolean): ExpenseAccount {
  const { rows, totals } = expenseAccounts(
    db()
      .requests.filter((r) => !r.withdrawnAt && keep(r))
      .map((r) => ({ person: r.requester, project: r.project, status: r.status, amountPoisha: r.amountPoisha })),
  );
  return { rows, totalPoisha: totals.totalPoisha, paidPoisha: totals.paidPoisha, duePoisha: totals.duePoisha };
}

export const EMPTY_ACCOUNT: ExpenseAccount = { rows: [], totalPoisha: 0, paidPoisha: 0, duePoisha: 0 };

export const MAX_REQUEST_POISHA = lakh(5);

// Salary: invented fixed monthly amounts in taka, with the raise that applied from July 2026.
export const SALARY: Record<string, { before: number; from: number }> = {
  usr_monir: { before: 4_20_000, from: 4_50_000 },
  usr_tanvir: { before: 3_00_000, from: 3_20_000 },
  usr_farhan: { before: 1_70_000, from: 1_85_000 },
  usr_rafi: { before: 1_50_000, from: 1_60_000 },
  usr_sadia: { before: 88_000, from: 95_000 },
  usr_ayesha: { before: 1_02_000, from: 1_10_000 },
  usr_tahmina: { before: 98_000, from: 1_05_000 },
  usr_nadia: { before: 52_000, from: 55_000 },
  usr_misbah: { before: 78_000, from: 85_000 },
  usr_imran: { before: 60_000, from: 60_000 },
  usr_karim: { before: 65_000, from: 70_000 },
};
export const RAISE_FROM: MonthKey = "2026-07";
export const SALARY_SINCE: MonthKey = "2025-07";

/** Gross split the usual Bangladeshi way. Integer poisha; the remainder stays in basic. */
export function salaryLines(grossPoisha: number): SalaryLine[] {
  const house = Math.floor((grossPoisha * 30) / 100);
  const medical = Math.floor((grossPoisha * 6) / 100);
  const conveyance = Math.floor((grossPoisha * 4) / 100);
  return [
    { label: "Basic", kind: "earning", amountPoisha: grossPoisha - house - medical - conveyance },
    { label: "House rent", kind: "earning", amountPoisha: house },
    { label: "Medical allowance", kind: "earning", amountPoisha: medical },
    { label: "Conveyance", kind: "earning", amountPoisha: conveyance },
  ];
}

/** The day itself, or the Sunday after when it falls on the Friday and Saturday weekend. */
export function firstWorkingDayFrom(day: DayKey): DayKey {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 5 ? addDays(day, 2) : weekday === 6 ? addDays(day, 1) : day;
}

export function salaryMonthsFor(personId: string): SalaryMonth[] {
  const plan = SALARY[personId];
  const person = people.find((p) => p.id === personId);
  if (!plan || !person || person.status !== "active") return [];
  const joined = monthOfDay(dhakaDayKey(person.joinedAt));
  let month = joined > SALARY_SINCE ? joined : SALARY_SINCE;
  const out: SalaryMonth[] = [];
  while (month <= CURRENT_MONTH) {
    const gross = taka(month >= RAISE_FROM ? plan.from : plan.before);
    const paid = month < CURRENT_MONTH;
    out.push({
      id: `sal_${personId.slice(4)}_${month.replace("-", "")}`,
      month,
      grossPoisha: gross,
      deductionsPoisha: 0,
      netPoisha: gross,
      status: paid ? "paid" : "pending",
      paidOn: paid ? firstWorkingDayFrom(dayIn(shiftMonth(month, 1), 2)) : null,
    });
    month = shiftMonth(month, 1);
  }
  return out.reverse();
}
