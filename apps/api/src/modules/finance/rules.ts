import type { DayKey, ExpenseRequestStatus, FinanceMonth, FinanceTransaction, FundSheet, MonthKey, SalaryLine } from "@big-brain/types";
import { categoryOfHead, dhakaDayKey, EXPENSE_CATEGORY_LABEL, formatTaka } from "@big-brain/shared";

/*
 * Pure finance rules, ported from the api-client mock (packages/api-client/src/modules/finance.ts)
 * so the Worker does not bundle the mock transport. Keep the two in step.
 */

/** The clock the finance rules use. Tests move it to the fixtures' "now" (Wed 18 Nov 2026). */
export const clock = { now: (): number => Date.now() };

/** Today in Dhaka, "2026-11-18". */
export function todayDhaka(): DayKey {
  return dhakaDayKey(clock.now());
}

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

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Plain taka with two decimals for spreadsheets: 125000.50. */
function csvAmount(poisha: number): string {
  return formatTaka(poisha, { symbol: false }).replace(/,/g, "");
}

/** The fund sheet as CSV. Voided rows are listed but left out of the totals. */
export function fundCsv(sheet: FundSheet): string {
  const header = ["Expense ID", "Date", "Type", "Category", "Budget head", "Description", "Vendor / payee", "Project", "Receipt ref", "Entered by", "Amount (BDT)", "Status"];
  const rows = [...sheet.transactions]
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.createdAt.localeCompare(b.createdAt))
    .map((t: FinanceTransaction) => [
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

/** Largest amount an expense request may ask for: 5 lakh taka in poisha. */
export const MAX_REQUEST_POISHA = 5_00_000 * 100;

/** The six months the overview covers, oldest first, ending at `current`. */
export function windowMonths(current: MonthKey): MonthKey[] {
  return Array.from({ length: 6 }, (_, i) => shiftMonth(current, i - 5));
}

/** "EXP-0187" from 187. */
export function requestReference(n: number): string {
  return `EXP-${String(n).padStart(4, "0")}`;
}
