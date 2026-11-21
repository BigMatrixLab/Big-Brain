import type { DayKey, EntityId, FinanceOverview, Fund, FundSheet, FundSheetSummary, PortfolioKeyFigures, TransactionStatus } from "@big-brain/types";
import { expenseSortKey, FUND_STATUS_LABEL, piText, statusOf, TAG_LABEL } from "./fund-view";

/*
 * What the fund sheet and overview exports contain, shared by the Excel workbook (export-workbook.ts)
 * and the print view (print-view.ts), so both follow the owner's sheet the same way
 * (docs/01-product/finance-v2-plan.md, sections 2 and 3). Money stays integer poisha here;
 * each format turns it into taka its own way.
 */

export type ExportFormat = "xlsx" | "pdf" | "csv";

/** "HealthTech - Remote Patient Monitoring" -> "HealthTech": the name before " - " or ":". */
export function shortName(name: string): string {
  return name.split(/\s[-:]\s|:/)[0]?.trim() || name.trim();
}

/** The short name, file safe: letters, digits and hyphens. */
export function fileSlug(name: string): string {
  return shortName(name).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "fund";
}

/** "HealthTech-fund-sheet-2026-11-21.xlsx". */
export function fundFileName(fund: Pick<Fund, "name">, today: DayKey, ext: "xlsx" | "pdf"): string {
  return `${fileSlug(fund.name)}-fund-sheet-${today}.${ext}`;
}

/** "finance-portfolio-2026-11-21.xlsx". */
export function overviewFileName(today: DayKey, ext: "xlsx" | "pdf"): string {
  return `finance-portfolio-${today}.${ext}`;
}

/** A Lab grant uses the sheet's grant wording and always lists PI, RAs and award ID. */
export function isGrant(fund: Pick<Fund, "tags">): boolean {
  return fund.tags.includes("lab_grant");
}

export interface DetailLine {
  label: string;
  value: string;
}

/** The header card's left block, in the sheet's order. Company funds leave out PI, RAs and award ID when unset. */
export function fundDetails(fund: Fund, day: (d: DayKey) => string): DetailLine[] {
  const grant = isGrant(fund);
  const pi = piText(fund);
  const lines: DetailLine[] = [{ label: "Project title", value: fund.name }];
  if (grant || pi) lines.push({ label: "Principal investigator (PI)", value: pi ?? "Not set" });
  if (grant || fund.ras.length) lines.push({ label: "Assigned RAs", value: fund.ras.length ? fund.ras.map((r) => r.name).join(", ") : "None assigned" });
  lines.push({ label: "Project duration", value: `${day(fund.startsOn)} to ${day(fund.endsOn)}` });
  if (grant || fund.awardId) lines.push({ label: "Grant award ID", value: fund.awardId ?? "Not set" });
  lines.push({ label: "Funder or source", value: fund.source });
  return lines;
}

export type BudgetLine = { label: string; kind: "money"; poisha: number } | { label: string; kind: "share"; basisPoints: number } | { label: string; kind: "text"; text: string };

/** The header card's computed block. */
export function budgetLines(fund: Fund, summary: FundSheetSummary): BudgetLine[] {
  return [
    { label: "Total award amount", kind: "money", poisha: summary.awardPoisha },
    { label: "Total spent", kind: "money", poisha: summary.spentPoisha },
    { label: "Remaining balance", kind: "money", poisha: summary.remainingPoisha },
    { label: "Budget utilization", kind: "share", basisPoints: summary.utilisationBasisPoints },
    { label: "Project status", kind: "text", text: FUND_STATUS_LABEL[fund.effectiveStatus] },
  ];
}

export interface RegisterLine {
  expenseNo: string;
  date: DayKey;
  category: string;
  description: string;
  payee: string;
  amountPoisha: number;
  receiptRef: string;
  status: TransactionStatus;
}

/** The expense register: expenses only (income is not on the sheet), void rows kept, by Expense ID then date. */
export function registerLines(sheet: Pick<FundSheet, "transactions">): RegisterLine[] {
  return sheet.transactions
    .filter((t) => t.direction === "expense")
    .sort((a, b) => expenseSortKey(a).localeCompare(expenseSortKey(b)) || a.occurredOn.localeCompare(b.occurredOn))
    .map((t) => ({
      expenseNo: t.expenseNo ?? "",
      date: t.occurredOn,
      category: t.budgetHeadName ?? "",
      description: t.description,
      payee: t.payee?.name ?? t.counterparty ?? "",
      amountPoisha: t.amountPoisha,
      receiptRef: t.receiptRef ?? "",
      status: statusOf(t),
    }));
}

export const REGISTER_COLUMNS = ["Expense ID", "Date", "Category", "Description", "Vendor / Payee", "Amount", "Receipt ref", "Status"] as const;

/** "Grant expense register" for a Lab grant, "Expense register" otherwise. */
export function registerTitle(fund: Pick<Fund, "tags">): string {
  return isGrant(fund) ? "Grant expense register" : "Expense register";
}

export interface KeyFigure {
  label: string;
  caption: string;
  kind: "money" | "share" | "count";
  value: number;
}

/** The Overview sheet's key figures row, with the sheet's captions. */
export function keyFigures(k: PortfolioKeyFigures): KeyFigure[] {
  return [
    { label: "Total grant awards", caption: "Across all awards", kind: "money", value: k.totalAwardPoisha },
    { label: "Total expenses", caption: "Cumulative incurred", kind: "money", value: k.totalSpentPoisha },
    { label: "Remaining balance", caption: "Total unspent", kind: "money", value: k.remainingPoisha },
    { label: "Portfolio burn rate", caption: "Budget utilization", kind: "share", value: k.burnRateBasisPoints },
    { label: "Active projects", caption: "Funded grants", kind: "count", value: k.activeProjects },
    { label: "Pending approvals", caption: "Items awaiting review", kind: "count", value: k.pendingApprovals },
  ];
}

export const PORTFOLIO_COLUMNS = ["Project", "Principal investigator", "Assigned RAs", "Project duration", "Total award", "Total spent", "Remaining balance", "% burned", "Status"] as const;

/** The entity whose letterhead the overview prints on: the one every listed fund belongs to, else null (neutral). */
export function overviewEntity(o: Pick<FinanceOverview, "entity" | "funds">): EntityId | null {
  if (o.entity !== "all") return o.entity;
  const entities = new Set(o.funds.map((f) => f.entityId));
  if (entities.size !== 1) return null;
  return [...entities][0] ?? null;
}

const ENTITY_WORD: Record<"all" | EntityId, string> = { all: "All", solutions: "Solutions", lab: "Lab" };

/** "Entity: All · Tag: Lab grant · Status: Active". */
export function overviewFilterText(o: Pick<FinanceOverview, "entity" | "tag" | "status">): string {
  const tag = o.tag === "all" ? "All" : TAG_LABEL[o.tag];
  const status = o.status === "all" ? "All" : FUND_STATUS_LABEL[o.status];
  return `Entity: ${ENTITY_WORD[o.entity]} · Tag: ${tag} · Status: ${status}`;
}

/** Column heading for a fund in the category breakdown: its short name. */
export function fundColumnLabel(f: { name: string }): string {
  return shortName(f.name);
}
