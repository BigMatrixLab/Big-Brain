import type { FundStatusFilter, FundTagFilter, PortfolioRow } from "@big-brain/types";
import type { SortState, SortValue } from "@big-brain/ui";

/*
 * Pure helpers for the Finance overview's portfolio (docs/01-product/finance-v2-plan.md, section 3).
 * Filters live in the URL query (?tag=lab_grant&status=active); the sort stays on the page.
 */

const TAGS: readonly FundTagFilter[] = ["all", "lab_grant", "company_fund"];
const STATUSES: readonly FundStatusFilter[] = ["all", "active", "planned", "closed"];

/** The tag filter from the URL, "all" when missing or unknown. */
export function parseTagFilter(value: string | null | undefined): FundTagFilter {
  return TAGS.includes(value as FundTagFilter) ? (value as FundTagFilter) : "all";
}

/** The status filter from the URL, "all" when missing or unknown. */
export function parseStatusFilter(value: string | null | undefined): FundStatusFilter {
  return STATUSES.includes(value as FundStatusFilter) ? (value as FundStatusFilter) : "all";
}

/** URL query patch for a filter: "all" removes the parameter. */
export function filterPatch(key: "tag" | "status", value: string): Record<string, string | null> {
  return { [key]: value === "all" ? null : value };
}

/** The PI's name, the outside PI's name, or null. */
export function rowPiText(row: Pick<PortfolioRow, "pi" | "piName">): string | null {
  return row.pi?.name ?? row.piName ?? null;
}

/** "Nadia Karim, Ayesha Siddiqua", or null. */
export function rowRasText(row: Pick<PortfolioRow, "ras">): string | null {
  return row.ras.length ? row.ras.map((r) => r.name).join(", ") : null;
}

const STATUS_ORDER = { active: 0, planned: 1, closed: 2 } as const;

/** Sort values for each sortable portfolio column. Money in integer poisha, shares in basis points. */
export const PORTFOLIO_SORT: Record<string, (row: PortfolioRow) => SortValue> = {
  name: (r) => r.name,
  pi: (r) => rowPiText(r),
  ras: (r) => rowRasText(r),
  duration: (r) => r.startsOn,
  award: (r) => r.awardPoisha,
  spent: (r) => r.spentPoisha,
  remaining: (r) => r.remainingPoisha,
  burned: (r) => r.burnedBasisPoints,
  status: (r) => STATUS_ORDER[r.status],
};

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function compare(a: SortValue, b: SortValue): number {
  const empty = (v: SortValue) => v === null || v === undefined || v === "";
  if (empty(a) && empty(b)) return 0;
  if (empty(a)) return 1;
  if (empty(b)) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return collator.compare(String(a), String(b));
}

/**
 * Rows sorted by the chosen column; the server's order (creation order) when unsorted.
 * Blank values (no PI, no RAs) always sort last. Stable for equal values.
 */
export function sortPortfolio(rows: readonly PortfolioRow[], sort: SortState | null): PortfolioRow[] {
  const get = sort ? PORTFOLIO_SORT[sort.columnId] : undefined;
  if (!sort || !get) return rows.slice();
  const sign = sort.direction === "ascending" ? 1 : -1;
  return rows
    .map((row, i) => ({ row, i }))
    .sort((x, y) => {
      const a = get(x.row);
      const b = get(y.row);
      const blank = (v: SortValue) => v === null || v === undefined || v === "";
      if (blank(a) || blank(b)) return compare(a, b) || x.i - y.i;
      return sign * compare(a, b) || x.i - y.i;
    })
    .map((x) => x.row);
}

/** Over 100% burned is over budget; 90% and up is close to it. */
export function burnTone(bp: number): "danger" | "attention" | "default" {
  if (bp > 10_000) return "danger";
  if (bp >= 9_000) return "attention";
  return "default";
}
