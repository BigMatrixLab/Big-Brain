import type { CellObject, Row, SheetData } from "write-excel-file/browser";
import type { DayKey, FinanceOverview, FundSheet } from "@big-brain/types";
import { LETTERHEADS } from "@big-brain/document-templates";
import { FUND_STATUS_LABEL, REGISTER_STATUS_LABEL } from "./fund-view";
import { rowPiText, rowRasText } from "./portfolio-view";
import {
  budgetLines,
  fundColumnLabel,
  fundDetails,
  fundFileName,
  isGrant,
  keyFigures,
  overviewFileName,
  overviewFilterText,
  PORTFOLIO_COLUMNS,
  REGISTER_COLUMNS,
  registerLines,
  registerTitle,
  shortName,
  type RegisterLine,
} from "./export-data";

/*
 * Excel workbooks for the fund sheet and the overview, laid out like the owner's sheet tabs
 * (finance-v2-plan.md, sections 2 and 3). Pure data in write-excel-file's shape: the library is
 * imported only when someone clicks Export (export-files.ts), so it stays out of the app bundle.
 * Amounts are number cells in taka with a lakh-grouped taka format; totals are values computed
 * in integer poisha by the API, so they match the screen exactly.
 */

/** ৳2,25,000.00 and ৳1,50,25,000.00: Excel groups by thousands, so lakh and crore need conditional sections. */
export const TAKA_FORMAT = '[>=10000000]"৳"##\\,##\\,##\\,##0.00;[>=100000]"৳"##\\,##\\,##0.00;"৳"#,##0.00';
export const PERCENT_FORMAT = "0.00%";
export const DATE_FORMAT = "yyyy-mm-dd";

export interface WorkbookSheet {
  /** Tab name, at most 31 characters. */
  sheet: string;
  data: SheetData;
  columns: { width: number }[];
  /** Frozen rows at the top. */
  stickyRowsCount: number;
}

export interface Workbook {
  fileName: string;
  sheets: WorkbookSheet[];
}

// ---------- Cells ----------

const BOLD = { fontWeight: "bold" } as const;

export function textCell(value: string, style: Partial<CellObject> = {}): CellObject {
  return { type: String, value, ...style };
}

/** Integer poisha as a number of taka with the taka format. */
export function moneyCell(poisha: number, style: Partial<CellObject> = {}): CellObject {
  if (!Number.isSafeInteger(poisha)) throw new TypeError("Amounts must be integer poisha");
  return { type: Number, value: poisha / 100, format: TAKA_FORMAT, align: "right", ...style };
}

/** Basis points as a fraction with the percent format: 2500 -> 0.25 shown as 25.00%. */
export function shareCell(basisPoints: number, style: Partial<CellObject> = {}): CellObject {
  return { type: Number, value: basisPoints / 10_000, format: PERCENT_FORMAT, align: "right", ...style };
}

export function countCell(value: number, style: Partial<CellObject> = {}): CellObject {
  return { type: Number, value, align: "right", ...style };
}

/** A Dhaka calendar day as a real date cell (UTC midnight, so no zone shifts the day). */
export function dayCell(day: DayKey): CellObject {
  const [y, m, d] = day.split("-").map(Number);
  return { type: Date, value: new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)), format: DATE_FORMAT };
}

const headerCell = (label: string, numeric = false): CellObject => textCell(label, { ...BOLD, bottomBorderStyle: "thin", ...(numeric ? { align: "right" } : {}) });
const titleRow = (title: string): Row => [textCell(title, { ...BOLD, fontSize: 14 })];
const sectionRow = (title: string): Row => [textCell(title, { ...BOLD, fontSize: 12 })];
const totalStyle = { ...BOLD, topBorderStyle: "thin" } as const;

/** Excel refuses tab names over 31 characters or with any of : \ / ? * [ ]. */
export function sheetName(name: string): string {
  return name.replace(/[:\\/?*[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "Sheet";
}

function registerRow(line: RegisterLine): Row {
  const voided = line.status === "void" ? { textDecoration: { strikethrough: true } } : {};
  return [
    textCell(line.expenseNo, voided),
    dayCell(line.date),
    textCell(line.category, voided),
    textCell(line.description, voided),
    textCell(line.payee, voided),
    moneyCell(line.amountPoisha, voided),
    textCell(line.receiptRef),
    textCell(REGISTER_STATUS_LABEL[line.status]),
  ];
}

const registerHeader = (): Row => REGISTER_COLUMNS.map((label) => headerCell(label, label === "Amount"));

/** Widths for the eight register columns; the header block above shares them. */
const FUND_COLUMNS = [28, 16, 18, 40, 26, 18, 12, 11].map((width) => ({ width }));

// ---------- Fund sheet ----------

/** The fund sheet as two tabs: the owner's grant tab, and a flat register with a frozen header for sorting and filtering. */
export function fundWorkbook(sheet: FundSheet, today: DayKey): Workbook {
  const { fund, summary } = sheet;
  const letterhead = LETTERHEADS[fund.entityId];
  const lines = registerLines(sheet);
  const sheetDay = (d: DayKey) => d;
  const details = fundDetails(fund, sheetDay);
  const budget = budgetLines(fund, summary);

  const data: SheetData = [titleRow(fund.name), [textCell(`${letterhead.legalName} · Fund sheet exported ${today}`)], []];
  for (let i = 0; i < Math.max(details.length, budget.length); i += 1) {
    const d = details[i];
    const b = budget[i];
    const row: Row = [d ? textCell(d.label, BOLD) : null, d ? textCell(d.value, { columnSpan: 3, wrap: true }) : null, null, null];
    if (b) {
      row.push(textCell(b.label, BOLD));
      row.push(b.kind === "money" ? moneyCell(b.poisha) : b.kind === "share" ? shareCell(b.basisPoints) : textCell(b.text, { align: "right" }));
    }
    data.push(row);
  }

  data.push([], sectionRow("Category summary"), [headerCell("Expense category"), headerCell("Total spent", true), headerCell("% of total", true)]);
  for (const c of summary.categories) data.push([textCell(c.removed ? `${c.name} (removed)` : c.name), moneyCell(c.spentPoisha), shareCell(c.shareBasisPoints)]);
  data.push([textCell("Total", totalStyle), moneyCell(summary.spentPoisha, totalStyle), shareCell(summary.spentPoisha > 0 ? 10_000 : 0, totalStyle)]);

  data.push([], sectionRow(registerTitle(fund)), registerHeader());
  for (const line of lines) data.push(registerRow(line));
  data.push([textCell("Total expenses disbursed", { ...totalStyle, columnSpan: 5 }), null, null, null, null, moneyCell(summary.spentPoisha, totalStyle)]);
  if (summary.pendingPoisha || summary.plannedPoisha) {
    data.push([textCell("Only approved expenses count. Not counted yet:"), null, null, null, textCell("Pending"), moneyCell(summary.pendingPoisha)]);
    data.push([null, null, null, null, textCell("Planned"), moneyCell(summary.plannedPoisha)]);
  }

  const tab = `${isGrant(fund) ? "Grant" : "Fund"} - ${fund.code ?? shortName(fund.name)}`;
  const flat: SheetData = [registerHeader(), ...lines.map(registerRow), [textCell("Total expenses disbursed", { ...totalStyle, columnSpan: 5 }), null, null, null, null, moneyCell(summary.spentPoisha, totalStyle)]];

  return {
    fileName: fundFileName(fund, today, "xlsx"),
    sheets: [
      { sheet: sheetName(tab), data, columns: FUND_COLUMNS, stickyRowsCount: 1 },
      { sheet: "Expense register", data: flat, columns: FUND_COLUMNS.map((c, i) => (i === 0 ? { width: 14 } : c)), stickyRowsCount: 1 },
    ],
  };
}

// ---------- Overview ----------

const OVERVIEW_WIDTHS = [30, 22, 28, 26, 18, 18, 18, 11, 10];

/** The owner's Overview tab: key figures, Master funding portfolio, Portfolio expense breakdown by category. */
export function overviewWorkbook(o: FinanceOverview, today: DayKey): Workbook {
  const figures = keyFigures(o.keyFigures);
  const data: SheetData = [titleRow("Finance portfolio"), [textCell(`Big Brain · Exported ${today} · ${overviewFilterText(o)}`)], []];
  data.push(figures.map((f) => textCell(f.label, BOLD)));
  data.push(figures.map((f) => (f.kind === "money" ? moneyCell(f.value, { fontSize: 12, ...BOLD }) : f.kind === "share" ? shareCell(f.value, { fontSize: 12, ...BOLD }) : countCell(f.value, { fontSize: 12, ...BOLD }))));
  data.push(figures.map((f) => textCell(f.caption, { fontStyle: "italic" })));

  data.push([], sectionRow("Master funding portfolio"), PORTFOLIO_COLUMNS.map((label, i) => headerCell(label, i >= 4 && i <= 7)));
  for (const r of o.portfolio.rows) {
    data.push([
      textCell(r.name, { wrap: true }),
      textCell(rowPiText(r) ?? ""),
      textCell(rowRasText(r) ?? "", { wrap: true }),
      textCell(`${r.startsOn} to ${r.endsOn}`),
      moneyCell(r.awardPoisha),
      moneyCell(r.spentPoisha),
      moneyCell(r.remainingPoisha),
      shareCell(r.burnedBasisPoints),
      textCell(FUND_STATUS_LABEL[r.status]),
    ]);
  }
  const t = o.portfolio.total;
  data.push([textCell("Total portfolio", totalStyle), textCell("", totalStyle), textCell("", totalStyle), textCell("", totalStyle), moneyCell(t.awardPoisha, totalStyle), moneyCell(t.spentPoisha, totalStyle), moneyCell(t.remainingPoisha, totalStyle), shareCell(t.burnedBasisPoints, totalStyle), textCell("", totalStyle)]);

  const b = o.categories;
  data.push([], sectionRow("Portfolio expense breakdown by category"));
  data.push([headerCell("Expense category"), ...b.funds.map((f) => headerCell(fundColumnLabel(f), true)), headerCell("Total portfolio", true), headerCell("% of total", true)]);
  for (const row of b.rows) data.push([textCell(row.name), ...row.byFund.map((v) => moneyCell(v)), moneyCell(row.totalPoisha), shareCell(row.shareBasisPoints)]);
  data.push([textCell("Total", totalStyle), ...b.totalsByFund.map((v) => moneyCell(v, totalStyle)), moneyCell(b.totalPoisha, totalStyle), shareCell(b.totalPoisha > 0 ? 10_000 : 0, totalStyle)]);

  const columnCount = Math.max(OVERVIEW_WIDTHS.length, b.funds.length + 3);
  const columns = Array.from({ length: columnCount }, (_, i) => ({ width: OVERVIEW_WIDTHS[i] ?? 18 }));
  return { fileName: overviewFileName(today, "xlsx"), sheets: [{ sheet: "Overview", data, columns, stickyRowsCount: 1 }] };
}
