import type { MonthKey, PayrollBulkResult, PayrollFundOption, PayrollPayment, PayrollRow, SalaryPaymentMethod } from "@big-brain/types";
import { formatDayKey, PAYMENT_METHOD_LABEL, PAYMENT_METHODS, parseMonthKey } from "@big-brain/shared";

/* Pure helpers for the payroll page (finance v2 plan, section 4). Money stays integer poisha. */

export const METHOD_OPTIONS = PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABEL[m] }));

export function methodLabel(method: SalaryPaymentMethod | null): string | null {
  return method ? PAYMENT_METHOD_LABEL[method] : null;
}

/** The month from `?month=`, or the fallback (the current Dhaka month) when it is missing or wrong. */
export function payrollMonth(raw: string | null, fallback: MonthKey): MonthKey {
  return parseMonthKey(raw) ?? fallback;
}

/** The month `delta` months from `month`: shiftMonth("2026-01", -1) is "2025-12". */
export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const index = y * 12 + (m - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** "Paid Wed 18 Nov 2026 by bank transfer". */
export function paidText(payment: Pick<PayrollPayment, "paidOn" | "method">): string {
  const method = methodLabel(payment.method);
  return `Paid ${formatDayKey(payment.paidOn)}${method ? ` by ${method.toLowerCase()}` : ""}`;
}

/** "HealthTech grant, RA salary". */
export function fundOptionLabel(o: PayrollFundOption): string {
  return `${o.fundName}${o.fundCode ? ` (${o.fundCode})` : ""}, ${o.budgetHeadName}`;
}

/** Rows that Mark paid can take: not paid yet and with a salary set. */
export function payableRows(rows: readonly PayrollRow[]): PayrollRow[] {
  return rows.filter((r) => r.status === "not_paid" && r.monthlyPoisha !== null);
}

/** Rows that Generate payslip can take: paid and without a payslip. */
export function payslipReadyRows(rows: readonly PayrollRow[]): PayrollRow[] {
  return rows.filter((r) => r.status === "paid" && r.payslip === null);
}

/** Splits a list into chunks of `size`, for bulk calls that stay within the API's limits. */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += Math.max(1, size)) out.push(items.slice(i, i + Math.max(1, size)));
  return out;
}

/** Joins the results of several bulk calls. */
export function mergeResults(results: readonly PayrollBulkResult[]): PayrollBulkResult {
  return { done: results.flatMap((r) => r.done), skipped: results.flatMap((r) => r.skipped) };
}

/** Toast copy for a bulk action: "Marked 3 people paid" and how many were skipped. */
export function bulkSummary(result: PayrollBulkResult, verb: "paid" | "payslips"): { title: string; description: string | undefined } {
  const n = result.done.length;
  const title = verb === "paid" ? `Marked ${n === 1 ? "1 person" : `${n} people`} paid` : `Generated ${n === 1 ? "1 payslip" : `${n} payslips`}`;
  const skipped = result.skipped.length;
  const description = skipped ? `${skipped} skipped: ${result.skipped.map((s) => s.reason).join(" ")}` : undefined;
  return { title, description };
}

/** The fund Mark paid starts with: the person's RA grant when payroll suggests one, else none. */
export function defaultFundId(row: Pick<PayrollRow, "suggestedFundId">, funds: readonly PayrollFundOption[]): string {
  return row.suggestedFundId && funds.some((f) => f.fundId === row.suggestedFundId) ? row.suggestedFundId : "";
}
