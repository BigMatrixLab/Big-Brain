import type { DayKey, ExpenseRequestStatus, FinanceMonth, FinanceTransaction, FundSheet, MonthKey } from "@big-brain/types";
import { categoryOfHead, EXPENSE_CATEGORY_LABEL, formatTaka } from "@big-brain/shared";
import { closedMonths } from "./finance-mock-helpers";

// ---------- Pure rules (shared by the mock and tests) ----------

/** "2026-10" for "2026-10-14". */
export function monthOfDay(day: DayKey): MonthKey {
  return day.slice(0, 7);
}

/** Month key shifted by `delta` months. */
export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  const [y = "2026", m = "1"] = month.split("-");
  const index = Number(y) * 12 + (Number(m) - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** "October 2026". */
export function monthName(month: MonthKey): string {
  const [y = "", m = "1"] = month.split("-");
  const name = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(Number(y), Number(m) - 1, 1)));
  return `${name} ${y}`;
}

/** True when the day falls in a closed month. */
export function isDayLocked(day: DayKey, closedMonths: readonly MonthKey[]): boolean {
  return closedMonths.includes(monthOfDay(day));
}

/** Sum of amounts for transactions that count (not voided). */
export function sumPoisha(rows: readonly Pick<FinanceTransaction, "amountPoisha" | "voidedAt">[]): number {
  return rows.reduce((total, row) => (row.voidedAt ? total : total + row.amountPoisha), 0);
}

export type Countable = Pick<FinanceTransaction, "fundId" | "direction" | "budgetHeadId" | "amountPoisha" | "voidedAt">;

/** Allocated, spent and remaining for one head. Remaining is negative when over budget. */
export function headTotals(head: { id: string; allocatedPoisha: number }, transactions: readonly Countable[]): { spentPoisha: number; remainingPoisha: number } {
  const spentPoisha = sumPoisha(transactions.filter((t) => t.direction === "expense" && t.budgetHeadId === head.id));
  return { spentPoisha, remainingPoisha: head.allocatedPoisha - spentPoisha };
}

/** Received, spent and balance for a fund. */
export function fundTotals(fundId: string, transactions: readonly Countable[]): { receivedPoisha: number; spentPoisha: number; balancePoisha: number } {
  const own = transactions.filter((t) => t.fundId === fundId);
  const receivedPoisha = sumPoisha(own.filter((t) => t.direction === "income"));
  const spentPoisha = sumPoisha(own.filter((t) => t.direction === "expense"));
  return { receivedPoisha, spentPoisha, balancePoisha: receivedPoisha - spentPoisha };
}

/** Latest month such that it and every earlier listed month are closed. */
export function closedThroughOf(months: readonly Pick<FinanceMonth, "month" | "status">[]): MonthKey | null {
  let through: MonthKey | null = null;
  for (const m of [...months].sort((a, b) => a.month.localeCompare(b.month))) {
    if (m.status !== "closed") break;
    through = m.month;
  }
  return through;
}

export type RequestAction = "approve" | "reject" | "markPaid" | "withdraw";

/**
 * Which status an action moves a request to, or null when it is not allowed from `status`.
 * Paying a pending request approves and pays it in one step ("Pay now").
 */
export function nextRequestStatus(status: ExpenseRequestStatus, action: RequestAction): ExpenseRequestStatus | "withdrawn" | null {
  if (action === "approve") return status === "pending" ? "approved" : null;
  if (action === "reject") return status === "pending" ? "rejected" : null;
  if (action === "markPaid") return status === "approved" || status === "pending" ? "paid" : null;
  return status === "pending" ? "withdrawn" : null;
}

export const STATUS_WORD: Record<ExpenseRequestStatus, string> = { pending: "pending", approved: "approved", rejected: "rejected", paid: "paid" };

export function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Plain taka with two decimals for spreadsheets: 125000.50. */
export function csvAmount(poisha: number): string {
  return formatTaka(poisha, { symbol: false }).replace(/,/g, "");
}

/** The fund sheet as CSV. Voided rows are listed but left out of the totals. */
export function fundCsv(sheet: FundSheet): string {
  const header = ["Expense ID", "Date", "Type", "Category", "Budget head", "Description", "Vendor / payee", "Project", "Receipt ref", "Entered by", "Amount (BDT)", "Status"];
  const rows = [...sheet.transactions]
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.createdAt.localeCompare(b.createdAt))
    .map((t) => [
      t.expenseNo ?? "",
      t.occurredOn,
      t.direction === "income" ? "Income" : "Expense",
      t.direction === "income" ? "" : EXPENSE_CATEGORY_LABEL[categoryOfHead(t.budgetHeadName)],
      t.budgetHeadName ?? "",
      t.description,
      t.counterparty ?? "",
      t.project?.name ?? "",
      t.receiptRef ?? t.receipt?.name ?? "",
      t.createdBy.name,
      csvAmount(t.direction === "income" ? t.amountPoisha : -t.amountPoisha),
      t.voidedAt ? "Voided" : isDayLocked(t.occurredOn, sheet.closedMonths) ? "Closed month" : "Open",
    ]);
  const f = sheet.fund;
  const totals = [
    ["", "", "", "", "", "Total received", "", "", "", "", csvAmount(f.receivedPoisha), ""],
    ["", "", "", "", "", "Total expenses disbursed", "", "", "", "", csvAmount(-f.spentPoisha), ""],
    ["", "", "", "", "", "Balance", "", "", "", "", csvAmount(f.balancePoisha), ""],
  ];
  return [header, ...rows, ...totals].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
