import { basisPoints, LAB_GRANT_CATEGORIES, type FundStatusValue } from "./fund-sheet";

/**
 * Finance overview as the owner's "Overview" sheet (docs/01-product/finance-v2-plan.md, section 3):
 * key figures, the master funding portfolio and the expense breakdown by category.
 * Shared by the API, the api-client mock and the web app. Money is integer poisha;
 * shares are integer basis points. Spent counts approved expenses only.
 */

export type FundTagValue = "lab_grant" | "company_fund";
export type PortfolioTagFilter = "all" | FundTagValue;
export type PortfolioStatusFilter = "all" | FundStatusValue;

/** One fund as the portfolio reads it: its header and the sheet's computed block. */
export interface PortfolioFund {
  id: string;
  name: string;
  code: string | null;
  tags: readonly FundTagValue[];
  /** Status shown (effective). */
  status: FundStatusValue;
  awardPoisha: number;
  /** Approved expenses. */
  spentPoisha: number;
  /** Pending expense rows, not counted in spent. */
  pendingPoisha: number;
  /** Approved spending per category (removed categories that hold spending included). */
  categories: readonly { name: string; spentPoisha: number }[];
}

/** A fund matches when it carries the tag (or the filter is "all") and its shown status matches. */
export function matchesPortfolioFilter(fund: { tags: readonly FundTagValue[]; status: FundStatusValue }, tag: PortfolioTagFilter = "all", status: PortfolioStatusFilter = "all"): boolean {
  return (tag === "all" || fund.tags.includes(tag)) && (status === "all" || fund.status === status);
}

export interface PortfolioTotals {
  awardPoisha: number;
  spentPoisha: number;
  pendingPoisha: number;
  /** award - spent. Negative when over spent. */
  remainingPoisha: number;
  /** spent as a share of award. */
  burnedBasisPoints: number;
}

/** The "Total portfolio" row. */
export function portfolioTotals(funds: readonly Pick<PortfolioFund, "awardPoisha" | "spentPoisha" | "pendingPoisha">[]): PortfolioTotals {
  const awardPoisha = funds.reduce((n, f) => n + f.awardPoisha, 0);
  const spentPoisha = funds.reduce((n, f) => n + f.spentPoisha, 0);
  const pendingPoisha = funds.reduce((n, f) => n + f.pendingPoisha, 0);
  return { awardPoisha, spentPoisha, pendingPoisha, remainingPoisha: awardPoisha - spentPoisha, burnedBasisPoints: basisPoints(spentPoisha, awardPoisha) };
}

export interface PendingCounts {
  /** Pending rows in the listed funds' expense registers. */
  expenses: number;
  expensesPoisha: number;
  /** Pending expense requests. Not tied to a fund until paid, so they follow the entity filter only. */
  requests: number;
  requestsPoisha: number;
}

export interface PortfolioKeyFigures {
  /** "Across all awards". */
  totalAwardPoisha: number;
  /** "Cumulative incurred": approved expenses. */
  totalSpentPoisha: number;
  /** "Total unspent": award - spent. */
  remainingPoisha: number;
  /** "Budget utilisation": spent as a share of award. */
  burnRateBasisPoints: number;
  /** "Funded grants": listed funds whose shown status is active. */
  activeProjects: number;
  /** "Items awaiting review": pending expense rows plus pending expense requests. */
  pendingApprovals: number;
  pendingExpenses: number;
  pendingExpensesPoisha: number;
  pendingRequests: number;
  pendingRequestsPoisha: number;
}

export function portfolioKeyFigures(funds: readonly PortfolioFund[], pending: PendingCounts): PortfolioKeyFigures {
  const totals = portfolioTotals(funds);
  return {
    totalAwardPoisha: totals.awardPoisha,
    totalSpentPoisha: totals.spentPoisha,
    remainingPoisha: totals.remainingPoisha,
    burnRateBasisPoints: totals.burnedBasisPoints,
    activeProjects: funds.filter((f) => f.status === "active").length,
    pendingApprovals: pending.expenses + pending.requests,
    pendingExpenses: pending.expenses,
    pendingExpensesPoisha: pending.expensesPoisha,
    pendingRequests: pending.requests,
    pendingRequestsPoisha: pending.requestsPoisha,
  };
}

/** A portfolio table row: the fund's header plus its computed block. `P` is the person shape (PersonRef). */
export interface PortfolioRowOf<P> {
  fundId: string;
  name: string;
  code: string | null;
  tags: FundTagValue[];
  status: FundStatusValue;
  pi: P | null;
  /** An outside PI's name when `pi` is null. */
  piName: string | null;
  ras: P[];
  startsOn: string;
  endsOn: string;
  awardPoisha: number;
  spentPoisha: number;
  pendingPoisha: number;
  remainingPoisha: number;
  burnedBasisPoints: number;
}

export interface PortfolioRowSource<P> {
  id: string;
  name: string;
  code: string | null;
  tags: readonly FundTagValue[];
  effectiveStatus: FundStatusValue;
  pi: P | null;
  piName: string | null;
  ras: readonly P[];
  startsOn: string;
  endsOn: string;
}

export function portfolioRow<P>(fund: PortfolioRowSource<P>, summary: { awardPoisha: number; spentPoisha: number; pendingPoisha: number }): PortfolioRowOf<P> {
  return {
    fundId: fund.id,
    name: fund.name,
    code: fund.code,
    tags: [...fund.tags],
    status: fund.effectiveStatus,
    pi: fund.pi,
    piName: fund.piName,
    ras: [...fund.ras],
    startsOn: fund.startsOn,
    endsOn: fund.endsOn,
    awardPoisha: summary.awardPoisha,
    spentPoisha: summary.spentPoisha,
    pendingPoisha: summary.pendingPoisha,
    remainingPoisha: summary.awardPoisha - summary.spentPoisha,
    burnedBasisPoints: basisPoints(summary.spentPoisha, summary.awardPoisha),
  };
}

export interface CategoryBreakdownRow {
  /** Category name as first written ("RA salary"). Names match across funds ignoring case and spaces. */
  name: string;
  /** Approved spending per fund, in the order of `CategoryBreakdown.funds`. */
  byFund: number[];
  /** "Total portfolio". */
  totalPoisha: number;
  /** "% of total expenses". */
  shareBasisPoints: number;
}

export interface CategoryBreakdown {
  /** The columns, one per listed fund. */
  funds: { id: string; name: string; code: string | null }[];
  rows: CategoryBreakdownRow[];
  /** The total row: each fund's spending across categories. */
  totalsByFund: number[];
  totalPoisha: number;
}

const categoryKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/**
 * Categories as rows, one column per fund. The sheet's five Lab grant categories always come first,
 * in the sheet's order; other categories in use follow, largest total first, then by name.
 */
export function categoryBreakdown(funds: readonly PortfolioFund[]): CategoryBreakdown {
  const rows = new Map<string, CategoryBreakdownRow>();
  const rowFor = (name: string) => {
    const key = categoryKey(name);
    let row = rows.get(key);
    if (!row) {
      row = { name: name.trim(), byFund: funds.map(() => 0), totalPoisha: 0, shareBasisPoints: 0 };
      rows.set(key, row);
    }
    return row;
  };
  for (const name of LAB_GRANT_CATEGORIES) rowFor(name);
  funds.forEach((fund, i) => {
    for (const c of fund.categories) {
      const row = rowFor(c.name);
      row.byFund[i] = (row.byFund[i] ?? 0) + c.spentPoisha;
      row.totalPoisha += c.spentPoisha;
    }
  });
  const totalsByFund = funds.map((_, i) => [...rows.values()].reduce((n, r) => n + (r.byFund[i] ?? 0), 0));
  const totalPoisha = totalsByFund.reduce((n, v) => n + v, 0);
  const fixed = new Set(LAB_GRANT_CATEGORIES.map(categoryKey));
  const ordered = [
    ...LAB_GRANT_CATEGORIES.map((name) => rows.get(categoryKey(name))!),
    ...[...rows.entries()]
      .filter(([key]) => !fixed.has(key))
      .map(([, row]) => row)
      .sort((a, b) => b.totalPoisha - a.totalPoisha || a.name.localeCompare(b.name)),
  ];
  for (const row of ordered) row.shareBasisPoints = basisPoints(row.totalPoisha, totalPoisha);
  return { funds: funds.map((f) => ({ id: f.id, name: f.name, code: f.code })), rows: ordered, totalsByFund, totalPoisha };
}
