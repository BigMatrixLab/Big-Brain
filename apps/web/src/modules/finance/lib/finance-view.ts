import type {
  DayKey,
  ExpenseRequest,
  ExpenseRequestStatus,
  FinanceBudgetHead,
  FinanceTransaction,
  Level,
  MonthKey,
  RequestCategory,
  SalaryMonth,
  TransactionDirection,
} from "@big-brain/types";
import { formatTaka } from "@big-brain/shared";

/*
 * Pure helpers for the Finance pages. Money is integer poisha throughout;
 * these never turn amounts into floats.
 */

const RANK: Record<Level, number> = { member: 0, admin: 1, superadmin: 2 };

/** "2026-10" for "2026-10-14". */
export function monthOf(day: DayKey): MonthKey {
  return day.slice(0, 7);
}

/** "October 2026". */
export function monthLabel(month: MonthKey): string {
  const [y = "", m = "1"] = month.split("-");
  const name = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(Number(y), Number(m) - 1, 1)));
  return `${name} ${y}`;
}

/** "Oct" for a month key. */
export function monthShort(month: MonthKey): string {
  return monthLabel(month).slice(0, 3);
}

/** "October" for a month key, for button labels like "Close October". */
export function monthOnly(month: MonthKey): string {
  return monthLabel(month).split(" ")[0] ?? month;
}

export function isLocked(day: DayKey, closedMonths: readonly MonthKey[]): boolean {
  return closedMonths.includes(monthOf(day));
}

export interface TransactionFilter {
  /** "all" or a month key. */
  month: string;
  /** "all" or a budget head id. */
  headId: string;
  direction: "all" | TransactionDirection;
}

export const ALL_TRANSACTIONS: TransactionFilter = { month: "all", headId: "all", direction: "all" };

export function filterTransactions(rows: readonly FinanceTransaction[], filter: TransactionFilter): FinanceTransaction[] {
  return rows.filter(
    (t) =>
      (filter.month === "all" || monthOf(t.occurredOn) === filter.month) &&
      (filter.headId === "all" || t.budgetHeadId === filter.headId) &&
      (filter.direction === "all" || t.direction === filter.direction),
  );
}

export interface SheetTotals {
  incomePoisha: number;
  expensePoisha: number;
  /** income - expense. */
  netPoisha: number;
  /** Rows that count (not voided). */
  counted: number;
  voided: number;
}

/** Totals for the rows on screen. Voided rows are shown but never counted. */
export function sheetTotals(rows: readonly FinanceTransaction[]): SheetTotals {
  let incomePoisha = 0;
  let expensePoisha = 0;
  let voided = 0;
  for (const t of rows) {
    if (t.voidedAt) {
      voided += 1;
      continue;
    }
    if (t.direction === "income") incomePoisha += t.amountPoisha;
    else expensePoisha += t.amountPoisha;
  }
  return { incomePoisha, expensePoisha, netPoisha: incomePoisha - expensePoisha, counted: rows.length - voided, voided };
}

/** Share of the head used at which it shows "Near limit" (SegmentBar uses the same). */
export const NEAR_LIMIT_PERCENT = 90;

export type HeadState = "ok" | "near" | "over";

export function headState(head: Pick<FinanceBudgetHead, "allocatedPoisha" | "spentPoisha">): HeadState {
  if (head.spentPoisha > head.allocatedPoisha) return "over";
  if (head.allocatedPoisha > 0 && head.spentPoisha * 100 >= head.allocatedPoisha * NEAR_LIMIT_PERCENT) return "near";
  return "ok";
}

/** "৳1,20,000.00 left" or "Over by ৳5,000.00". */
export function remainingText(head: Pick<FinanceBudgetHead, "remainingPoisha">): string {
  return head.remainingPoisha < 0 ? `Over by ${formatTaka(-head.remainingPoisha)}` : `${formatTaka(head.remainingPoisha)} left`;
}

/** Signed amount for a sheet row: "+৳6,00,000.00" or "-৳1,850.00". */
export function signedAmount(t: Pick<FinanceTransaction, "direction" | "amountPoisha">): string {
  return formatTaka(t.direction === "income" ? t.amountPoisha : -t.amountPoisha, { signed: true });
}

/** Percentage change, rounded, or null when there is no baseline. */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) * 100) / previous);
}

// ---------- Forms ----------

export interface TransactionDraft {
  direction: TransactionDirection;
  occurredOn: string;
  budgetHeadId: string;
  description: string;
  counterparty: string;
  amountPoisha: number | null;
  projectId: string;
  receiptRef: string;
}

export type TransactionErrors = Partial<Record<"occurredOn" | "budgetHeadId" | "description" | "amountPoisha", string>>;

export function validateTransaction(draft: TransactionDraft, closedMonths: readonly MonthKey[], today: DayKey): TransactionErrors {
  const errors: TransactionErrors = {};
  if (draft.amountPoisha === null || draft.amountPoisha <= 0) errors.amountPoisha = "Enter an amount above zero, like 12,500.";
  if (!draft.occurredOn) errors.occurredOn = "Pick the date the money moved.";
  else if (draft.occurredOn > today) errors.occurredOn = "Pick today or an earlier day.";
  else if (isLocked(draft.occurredOn, closedMonths)) errors.occurredOn = `${monthLabel(monthOf(draft.occurredOn))} is closed. Pick a day in an open month, or reopen it first.`;
  if (draft.direction === "expense" && !draft.budgetHeadId) errors.budgetHeadId = "Pick the category this expense comes from.";
  if (!draft.description.trim()) errors.description = "Write what the money was for, like \"Bus fares to Sylhet\".";
  return errors;
}

export interface RequestDraft {
  purpose: string;
  amountPoisha: number | null;
  expenseDate: string;
  category: "" | RequestCategory;
  /** "project" charges one of the person's projects; "other" needs a short note instead. */
  chargeTo: "project" | "other";
  projectId: string;
  projectOther: string;
  receiptName: string | null;
}

export type RequestErrors = Partial<Record<"purpose" | "amountPoisha" | "expenseDate" | "category" | "projectId" | "projectOther" | "receipt", string>>;

/** Requests above this go through a fund expense instead. */
export const MAX_REQUEST_POISHA = 5_00_000 * 100;

export function validateRequest(draft: RequestDraft, today: DayKey): RequestErrors {
  const errors: RequestErrors = {};
  if (draft.purpose.trim().length < 3) errors.purpose = "Say what the money was for, like \"Bus fares to Sylhet\".";
  if (draft.amountPoisha === null || draft.amountPoisha <= 0) errors.amountPoisha = "Enter the amount you spent, like 1,250.";
  else if (draft.amountPoisha > MAX_REQUEST_POISHA) errors.amountPoisha = "Requests go up to ৳5,00,000. Ask a Superadmin to record larger amounts as a fund expense.";
  if (!draft.expenseDate) errors.expenseDate = "Pick the day you spent the money.";
  else if (draft.expenseDate > today) errors.expenseDate = "Pick today or an earlier day.";
  if (!draft.category) errors.category = "Pick what the money is for, like Transportation.";
  if (draft.chargeTo === "project" && !draft.projectId) errors.projectId = "Pick the project, or choose Other if it is not for a project.";
  if (draft.chargeTo === "other" && draft.projectOther.trim().length < 2) errors.projectOther = "Say what it is for, like \"Office internet bill\".";
  if (!draft.receiptName) errors.receipt = "Attach a photo or PDF of the receipt.";
  return errors;
}

/** The API input fields for where the money goes: a project, or Other with its note. Never both. */
export function requestTarget(draft: Pick<RequestDraft, "chargeTo" | "projectId" | "projectOther">): { projectId: string | null; projectOther: string | null } {
  return draft.chargeTo === "project" ? { projectId: draft.projectId || null, projectOther: null } : { projectId: null, projectOther: draft.projectOther.trim() };
}

/** "Scriptor", or "Other: Office internet bill" for a request without a project. */
export function requestTargetLabel(request: Pick<ExpenseRequest, "project" | "projectOther">): string {
  if (request.project) return request.project.name;
  return request.projectOther ? `Other: ${request.projectOther}` : "Other";
}

export function hasErrors(errors: Record<string, string | undefined>): boolean {
  return Object.values(errors).some(Boolean);
}

// ---------- Requests ----------

export interface RequestPermissions {
  canApprove: boolean;
  canReject: boolean;
  canMarkPaid: boolean;
  /** Approve and pay a pending request in one step. Same rule as approving: never your own. */
  canPayNow: boolean;
  canWithdraw: boolean;
}

/** What the viewer may do with a request. The API checks the same rules. */
export function requestPermissions(request: Pick<ExpenseRequest, "status" | "requester">, viewer: { id: string; level: Level }): RequestPermissions {
  const superadmin = RANK[viewer.level] >= RANK.superadmin;
  const own = request.requester.id === viewer.id;
  return {
    canApprove: superadmin && !own && request.status === "pending",
    canReject: superadmin && request.status === "pending",
    canMarkPaid: superadmin && request.status === "approved",
    canPayNow: superadmin && !own && request.status === "pending",
    canWithdraw: own && request.status === "pending",
  };
}

const STATUS_ORDER: Record<ExpenseRequestStatus, number> = { pending: 0, approved: 1, rejected: 2, paid: 3 };

/** Pending first, then approved (waiting for payment), then the rest; newest first within each. */
export function sortForApprovals<T extends Pick<ExpenseRequest, "status" | "submittedAt">>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.submittedAt.localeCompare(a.submittedAt));
}

/** Splits a bulk selection into the rows that can be approved and the ones that cannot. */
export function approvable<T extends Pick<ExpenseRequest, "status" | "requester">>(rows: readonly T[], viewer: { id: string; level: Level }): { ok: T[]; skipped: T[] } {
  const ok: T[] = [];
  const skipped: T[] = [];
  for (const row of rows) (requestPermissions(row, viewer).canApprove ? ok : skipped).push(row);
  return { ok, skipped };
}

// ---------- Salary ----------

/** Years with salary months, newest first, as strings for a segmented control. */
export function salaryYears(months: readonly Pick<SalaryMonth, "month">[]): string[] {
  return [...new Set(months.map((m) => m.month.slice(0, 4)))].sort().reverse();
}

export function salaryTotals(months: readonly SalaryMonth[]): { paidNetPoisha: number; paidMonths: number; pending: SalaryMonth | undefined } {
  let paidNetPoisha = 0;
  let paidMonths = 0;
  for (const m of months) {
    if (m.status === "paid") {
      paidNetPoisha += m.netPoisha;
      paidMonths += 1;
    }
  }
  return { paidNetPoisha, paidMonths, pending: months.find((m) => m.status === "pending") };
}

/** "scriptor-fund-2026-11-18.csv" stays as the API names it; this only makes sure it ends in .csv. */
export function csvFileName(name: string): string {
  return name.toLowerCase().endsWith(".csv") ? name : `${name}.csv`;
}
