import type { ApprovalItem, HomeApprovals } from "@big-brain/types";
import { formatShortDayKey } from "@big-brain/shared";

type ExpenseItem = Extract<ApprovalItem, { kind: "expense" }>;
type LeaveItem = Extract<ApprovalItem, { kind: "leave" }>;
type FundItem = Extract<ApprovalItem, { kind: "fund_deadline" }>;

/** The word that always sits beside a row's icon, so the kind is never colour only. */
export const KIND_WORD: Record<ApprovalItem["kind"], string> = { expense: "Expense", leave: "Leave", fund_deadline: "Funding call" };

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** "Casual leave, Thu 3 Dec, 1 day" or "Sick leave, Sun 6 Dec to Tue 8 Dec, 3 days". */
export function leaveMeta(item: Pick<LeaveItem, "typeName" | "from" | "to" | "days">): string {
  const range = item.from === item.to ? formatShortDayKey(item.from) : `${formatShortDayKey(item.from)} to ${formatShortDayKey(item.to)}`;
  return `${item.typeName}, ${range}, ${plural(item.days, "day")}`;
}

/** Whole days from one Dhaka day key to another. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** "Closes today", "Closes tomorrow" or "Closes in 3 days, Sun 6 Dec". */
export function deadlineLabel(closesOn: string, today: string): string {
  const days = daysBetween(today, closesOn);
  if (days <= 0) return "Closes today";
  if (days === 1) return "Closes tomorrow";
  return `Closes in ${days} days, ${formatShortDayKey(closesOn)}`;
}

export function isSameItem(a: Pick<ApprovalItem, "kind" | "id">, b: Pick<ApprovalItem, "kind" | "id">): boolean {
  return a.kind === b.kind && a.id === b.id;
}

/** The inbox after one request is decided: the row leaves the list and the counts go down. */
export function withoutItem(approvals: HomeApprovals, item: ApprovalItem): HomeApprovals {
  if (!approvals.items.some((i) => isSameItem(i, item))) return approvals;
  const expense = item.kind === "expense" ? (item as ExpenseItem) : null;
  return {
    ...approvals,
    items: approvals.items.filter((i) => !isSameItem(i, item)),
    waiting: expense ? approvals.waiting.filter((w) => w.id !== expense.id) : approvals.waiting,
    count: Math.max(0, approvals.count - 1),
    expenseCount: expense ? Math.max(0, approvals.expenseCount - 1) : approvals.expenseCount,
    totalPoisha: expense ? Math.max(0, approvals.totalPoisha - expense.amountPoisha) : approvals.totalPoisha,
  };
}

export type { ExpenseItem, FundItem, LeaveItem };
