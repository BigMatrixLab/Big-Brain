import type { DayKey, EntityId, FinanceOverview, FundSheet } from "@big-brain/types";
import { formatBasisPoints, formatDayKey, formatTaka } from "@big-brain/shared";
import { FUND_STATUS_LABEL, REGISTER_STATUS_LABEL } from "./fund-view";
import { rowPiText, rowRasText } from "./portfolio-view";
import {
  budgetLines,
  fundColumnLabel,
  fundDetails,
  fundFileName,
  keyFigures,
  overviewEntity,
  overviewFileName,
  overviewFilterText,
  PORTFOLIO_COLUMNS,
  REGISTER_COLUMNS,
  registerLines,
  registerTitle,
  type DetailLine,
} from "./export-data";

/*
 * The print view's data: the fund sheet and the overview as text, ready for the A4 report pages
 * (decision 0005: the browser prints the PDF). Money as ৳2,25,000.00, dates as "Sun 1 Feb 2026".
 */

export interface ReportColumn {
  label: string;
  numeric?: boolean;
  /** Short codes and dates that read badly when broken over lines. */
  nowrap?: boolean;
}

export interface ReportRow {
  cells: string[];
  /** Void register rows print struck through. */
  struck?: boolean;
}

export interface ReportTable {
  columns: ReportColumn[];
  rows: ReportRow[];
  /** The total row, one cell per column. */
  total: string[];
}

export interface FundReport {
  entityId: EntityId;
  /** Document title for the browser tab and the saved file name. */
  fileName: string;
  title: string;
  exportedOn: string;
  details: DetailLine[];
  budget: DetailLine[];
  categories: ReportTable;
  registerTitle: string;
  register: ReportTable;
  /** "Not counted yet: ৳3,000.00 pending and ৳0.00 planned.", or null. */
  note: string | null;
}

export interface OverviewReport {
  /** Null prints on a neutral header (funds of both entities). */
  entityId: EntityId | null;
  fileName: string;
  title: string;
  exportedOn: string;
  filters: string;
  figures: { label: string; value: string; caption: string }[];
  portfolio: ReportTable;
  breakdown: ReportTable;
}

const NOWRAP = new Set<string>(["Expense ID", "Date", "Receipt ref"]);
const money = (poisha: number) => formatTaka(poisha);
const full = (bp: number) => formatBasisPoints(bp);

export function fundReport(sheet: FundSheet, today: DayKey): FundReport {
  const { fund, summary } = sheet;
  const lines = registerLines(sheet);
  const budget = budgetLines(fund, summary).map((b) => ({ label: b.label, value: b.kind === "money" ? money(b.poisha) : b.kind === "share" ? full(b.basisPoints) : b.text }));
  return {
    entityId: fund.entityId,
    fileName: fundFileName(fund, today, "pdf"),
    title: fund.name,
    exportedOn: formatDayKey(today),
    details: fundDetails(fund, formatDayKey),
    budget,
    categories: {
      columns: [{ label: "Expense category" }, { label: "Total spent", numeric: true }, { label: "% of total", numeric: true }],
      rows: summary.categories.map((c) => ({ cells: [c.removed ? `${c.name} (removed)` : c.name, money(c.spentPoisha), full(c.shareBasisPoints)] })),
      total: ["Total", money(summary.spentPoisha), full(summary.spentPoisha > 0 ? 10_000 : 0)],
    },
    registerTitle: registerTitle(fund),
    register: {
      columns: REGISTER_COLUMNS.map((label) => ({ label, numeric: label === "Amount", nowrap: NOWRAP.has(label) })),
      rows: lines.map((l) => ({
        cells: [l.expenseNo, formatDayKey(l.date), l.category, l.description, l.payee, money(l.amountPoisha), l.receiptRef, REGISTER_STATUS_LABEL[l.status]],
        struck: l.status === "void",
      })),
      total: ["Total expenses disbursed", "", "", "", "", money(summary.spentPoisha), "", ""],
    },
    note: summary.pendingPoisha || summary.plannedPoisha ? `Only approved expenses count. Not counted yet: ${money(summary.pendingPoisha)} pending and ${money(summary.plannedPoisha)} planned.` : null,
  };
}

export function overviewReport(o: FinanceOverview, today: DayKey): OverviewReport {
  const b = o.categories;
  const t = o.portfolio.total;
  return {
    entityId: overviewEntity(o),
    fileName: overviewFileName(today, "pdf"),
    title: "Finance portfolio",
    exportedOn: formatDayKey(today),
    filters: overviewFilterText(o),
    figures: keyFigures(o.keyFigures).map((f) => ({ label: f.label, caption: f.caption, value: f.kind === "money" ? money(f.value) : f.kind === "share" ? full(f.value) : String(f.value) })),
    portfolio: {
      columns: PORTFOLIO_COLUMNS.map((label, i) => ({ label, numeric: i >= 4 && i <= 7 })),
      rows: o.portfolio.rows.map((r) => ({
        cells: [r.name, rowPiText(r) ?? "", rowRasText(r) ?? "", `${formatDayKey(r.startsOn)} to ${formatDayKey(r.endsOn)}`, money(r.awardPoisha), money(r.spentPoisha), money(r.remainingPoisha), full(r.burnedBasisPoints), FUND_STATUS_LABEL[r.status]],
      })),
      total: ["Total portfolio", "", "", "", money(t.awardPoisha), money(t.spentPoisha), money(t.remainingPoisha), full(t.burnedBasisPoints), ""],
    },
    breakdown: {
      columns: [{ label: "Expense category" }, ...b.funds.map((f) => ({ label: fundColumnLabel(f), numeric: true })), { label: "Total portfolio", numeric: true }, { label: "% of total", numeric: true }],
      rows: b.rows.map((r) => ({ cells: [r.name, ...r.byFund.map(money), money(r.totalPoisha), full(r.shareBasisPoints)] })),
      total: ["Total", ...b.totalsByFund.map(money), money(b.totalPoisha), full(b.totalPoisha > 0 ? 10_000 : 0)],
    },
  };
}
