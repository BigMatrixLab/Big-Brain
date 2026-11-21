/**
 * Fund sheet rules shared by the API, the api-client mock and the web app
 * (docs/01-product/finance-v2-plan.md, section 2). Money is integer poisha;
 * shares are integer basis points (2500 = 25.00%), never floats.
 */

/** Categories a new Lab grant starts with, from the owner's grant sheet. */
export const LAB_GRANT_CATEGORIES = ["RA salary", "Equipment", "Data collection", "Transportation", "Others"] as const;

/** First receipt number when none exists yet: RCP-1001. */
export const FIRST_RECEIPT_NUMBER = 1001;

/** `part` as a share of `whole` in basis points, rounded half up. 0 when `whole` is 0 or less. */
export function basisPoints(part: number, whole: number): number {
  if (!Number.isSafeInteger(part) || !Number.isSafeInteger(whole)) throw new TypeError("Amounts must be integer poisha");
  if (whole <= 0) return 0;
  return Math.floor((part * 10_000 * 2 + whole) / (whole * 2));
}

/** 1234 -> "12.34%"; 2500 -> "25.00%"; -50 -> "-0.50%". */
export function formatBasisPoints(bp: number): string {
  const sign = bp < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(bp));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}%`;
}

/** "EXP-HT-001" from code "HT" and 1. Three digits, more when needed. */
export function expenseNumber(code: string, n: number): string {
  return `EXP-${code}-${String(n).padStart(3, "0")}`;
}

/** "RCP-2001" from 2001. */
export function receiptReference(n: number): string {
  return `RCP-${String(n).padStart(4, "0")}`;
}

/** The number after the highest one in `values` that start with `prefix` ("EXP-HT-"), or `first`. */
export function nextNumber(values: readonly (string | null | undefined)[], prefix: string, first = 1): number {
  let max = first - 1;
  for (const v of values) {
    if (!v || !v.startsWith(prefix)) continue;
    const n = Number(v.slice(prefix.length));
    if (Number.isSafeInteger(n) && n > max) max = n;
  }
  return max + 1;
}

/** Fund codes are 2 to 8 capital letters or digits, starting with a letter: "HT", "LAB26". */
export const FUND_CODE_PATTERN = /^[A-Z][A-Z0-9]{1,7}$/;

/** Upper-cases and strips what a person typed into a fund code field. */
export function normaliseFundCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}

export type FundStatusValue = "planned" | "active" | "closed";

/** Closed when set; otherwise planned before the start day and active from it (dates follow Dhaka days). */
export function effectiveFundStatus(status: FundStatusValue, startsOn: string, today: string): FundStatusValue {
  if (status === "closed") return "closed";
  return today < startsOn ? "planned" : "active";
}

export type RegisterStatus = "planned" | "pending" | "approved" | "void";

export interface CategoryInput {
  id: string;
  name: string;
  allocatedPoisha: number | null;
  removed: boolean;
}

/** Expense sums by category and status, as SQL groups them. Void rows are left out by the caller or ignored here. */
export interface ExpenseSum {
  headId: string | null;
  status: RegisterStatus;
  total: number;
}

export interface CategoryRow {
  id: string;
  name: string;
  allocatedPoisha: number | null;
  spentPoisha: number;
  shareBasisPoints: number;
  removed: boolean;
}

export interface SheetSummary {
  awardPoisha: number;
  spentPoisha: number;
  remainingPoisha: number;
  utilisationBasisPoints: number;
  plannedPoisha: number;
  pendingPoisha: number;
  categories: CategoryRow[];
}

/**
 * The sheet's computed block and category summary. Spent counts approved expenses only.
 * Removed categories stay listed while they hold approved spending.
 */
export function summariseSheet(awardPoisha: number, categories: readonly CategoryInput[], sums: readonly ExpenseSum[]): SheetSummary {
  const total = (status: RegisterStatus, headId?: string) =>
    sums.filter((s) => s.status === status && (headId === undefined || s.headId === headId)).reduce((n, s) => n + s.total, 0);
  const spentPoisha = total("approved");
  const rows = categories
    .map((c) => {
      const spent = total("approved", c.id);
      return { id: c.id, name: c.name, allocatedPoisha: c.allocatedPoisha, spentPoisha: spent, shareBasisPoints: basisPoints(spent, spentPoisha), removed: c.removed };
    })
    .filter((c) => !c.removed || c.spentPoisha !== 0);
  return {
    awardPoisha,
    spentPoisha,
    remainingPoisha: awardPoisha - spentPoisha,
    utilisationBasisPoints: basisPoints(spentPoisha, awardPoisha),
    plannedPoisha: total("planned"),
    pendingPoisha: total("pending"),
    categories: rows,
  };
}
