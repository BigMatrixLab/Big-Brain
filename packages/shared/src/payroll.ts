/*
 * Payroll rules shared by the API, the api-client mock and the web app (finance v2 plan,
 * section 4). Money is integer poisha. Pure functions only.
 */

/** How a salary was paid. */
export const PAYMENT_METHODS = ["bank_transfer", "cash", "cheque", "mobile_banking"] as const;
export type PaymentMethodValue = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABEL: Record<PaymentMethodValue, string> = {
  bank_transfer: "Bank transfer",
  cash: "Cash",
  cheque: "Cheque",
  mobile_banking: "Mobile banking",
};

/** Category names a salary may be filed under, most specific first: a grant's RA salary line, then a company fund's Salary. */
export const SALARY_CATEGORY_NAMES = ["RA salary", "Salary"] as const;

/** The category a payroll expense goes under in a fund, or undefined when the fund has neither. */
export function salaryCategoryOf<T extends { name: string }>(heads: readonly T[]): T | undefined {
  for (const name of SALARY_CATEGORY_NAMES) {
    const head = heads.find((h) => h.name.trim().toLowerCase() === name.toLowerCase());
    if (head) return head;
  }
  return undefined;
}

export interface PayrollTotalsValue {
  /** People with a salary for the month. */
  people: number;
  paidCount: number;
  payrollPoisha: number;
  paidPoisha: number;
  unpaidPoisha: number;
}

/**
 * Total payroll, paid and unpaid for a month. A paid row counts what was paid (net); an
 * unpaid row counts the salary in force; a row without a salary counts for nothing.
 */
export function payrollTotals(rows: readonly { monthlyPoisha: number | null; paidPoisha: number | null }[]): PayrollTotalsValue {
  let people = 0;
  let paidCount = 0;
  let paidPoisha = 0;
  let unpaidPoisha = 0;
  for (const r of rows) {
    if (r.paidPoisha !== null) {
      people++;
      paidCount++;
      paidPoisha += r.paidPoisha;
    } else if (r.monthlyPoisha !== null) {
      people++;
      unpaidPoisha += r.monthlyPoisha;
    }
  }
  return { people, paidCount, payrollPoisha: paidPoisha + unpaidPoisha, paidPoisha, unpaidPoisha };
}

/** "2026-11" for a "YYYY-MM" month, or null when it is not a real month. */
export function parseMonthKey(raw: string | null | undefined): string | null {
  if (!raw || !/^\d{4}-\d{2}$/.test(raw)) return null;
  const m = Number(raw.slice(5));
  return m >= 1 && m <= 12 ? raw : null;
}

/** The last day of a month as a day key, "2026-02-28". Leap years included. */
export function lastDayOfMonth(month: string): string {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(days).padStart(2, "0")}`;
}

/** Payslip document fields from a payment's lines: conveyance and other earnings fold into basic. */
export function payslipFields(input: { month: string; position: string; grossPoisha: number; deductionsPoisha: number; lines: readonly { label: string; kind: string; amountPoisha: number }[] }) {
  const line = (label: string) => input.lines.find((l) => l.kind === "earning" && l.label === label)?.amountPoisha ?? 0;
  const houseRent = line("House rent");
  const medical = line("Medical allowance");
  return {
    payMonth: input.month,
    position: input.position,
    basic: input.grossPoisha - houseRent - medical,
    houseRent,
    medical,
    deductions: input.deductionsPoisha,
  };
}

/** People per bulk "Mark selected paid" call: keeps one call well under 50 D1 queries. */
export const PAYROLL_PAY_CHUNK = 10;

/** People per bulk "Generate payslips" call: each payslip is a full document issue. */
export const PAYROLL_PAYSLIP_CHUNK = 3;
