import type { BudgetHeadName, DayKey, EntityId, ExpenseCategory, FinanceTransaction, Fund, FundInput, FundType, MonthKey } from "@big-brain/types";
import { categoryOfHead, EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABEL } from "@big-brain/shared";
import { isLocked } from "./finance-view";

/*
 * Pure helpers for the fund page laid out like the finance sheet's grant template:
 * the details card, the spend by category with its share, and the expense register.
 * Money stays integer poisha; shares are one-decimal percentages for display.
 */

/** The finance sheet's five heads, in its order, for new grants. */
export const SHEET_HEADS: BudgetHeadName[] = ["RA salary", "Equipment", "Data collection", "Transportation", "Others"];

/** "12.5%" from part and whole, as the sheet shows it. */
export function sharePct(part: number, whole: number): string {
  return whole > 0 ? `${((part * 100) / whole).toFixed(1)}%` : "0.0%";
}

/** Money the funder still owes: award minus received. Negative when more came in than the award. */
export function toReceive(fund: Pick<Fund, "totalPoisha" | "receivedPoisha">): number {
  return fund.totalPoisha - fund.receivedPoisha;
}

/** Share of the award received so far, rounded. */
export function receivedShare(fund: Pick<Fund, "totalPoisha" | "receivedPoisha">): number {
  return fund.totalPoisha > 0 ? Math.round((fund.receivedPoisha * 100) / fund.totalPoisha) : 0;
}

/** Share of the award spent, rounded, for meters. */
export function utilization(fund: Pick<Fund, "totalPoisha" | "spentPoisha">): number {
  return fund.totalPoisha > 0 ? Math.round((fund.spentPoisha * 100) / fund.totalPoisha) : 0;
}

export interface CategoryRow {
  category: ExpenseCategory;
  label: string;
  /** Budget of the heads in this category. */
  allocatedPoisha: number;
  spentPoisha: number;
  /** "18.4%" of everything spent from the fund. */
  share: string;
  /** Heads that report here, for "Travel, Field work" notes on older funds. */
  heads: string[];
}

/** Spend per sheet category: every category that has a head, in the sheet's order, plus the total. */
export function categoryRows(fund: Pick<Fund, "heads" | "spentPoisha">): { rows: CategoryRow[]; allocatedPoisha: number; spentPoisha: number } {
  const rows: CategoryRow[] = [];
  for (const category of EXPENSE_CATEGORIES) {
    const heads = fund.heads.filter((h) => categoryOfHead(h.name) === category);
    if (heads.length === 0) continue;
    const spentPoisha = heads.reduce((n, h) => n + h.spentPoisha, 0);
    rows.push({
      category,
      label: EXPENSE_CATEGORY_LABEL[category],
      allocatedPoisha: heads.reduce((n, h) => n + h.allocatedPoisha, 0),
      spentPoisha,
      share: sharePct(spentPoisha, fund.spentPoisha),
      heads: heads.map((h) => h.name),
    });
  }
  return { rows, allocatedPoisha: rows.reduce((n, r) => n + r.allocatedPoisha, 0), spentPoisha: rows.reduce((n, r) => n + r.spentPoisha, 0) };
}

/** The register's category: the sheet name for the row's head. Income has none. */
export function categoryLabel(t: Pick<FinanceTransaction, "direction" | "budgetHeadName">): string | null {
  return t.direction === "income" ? null : EXPENSE_CATEGORY_LABEL[categoryOfHead(t.budgetHeadName)];
}

export type RegisterStatus = "paid" | "received" | "voided";

export function registerStatus(t: Pick<FinanceTransaction, "direction" | "voidedAt">): RegisterStatus {
  if (t.voidedAt) return "voided";
  return t.direction === "income" ? "received" : "paid";
}

/** Sorts "EXP-HT-010" after "EXP-HT-009"; rows without a number go last. */
export function expenseSortKey(t: Pick<FinanceTransaction, "expenseNo" | "occurredOn" | "createdAt">): string {
  const n = /(\d+)$/.exec(t.expenseNo ?? "")?.[1];
  return n ? `0${n.padStart(8, "0")}` : `1${t.occurredOn}${t.createdAt}`;
}

/** Whether a row can still change: not voided, not in a closed month. */
export function editable(t: Pick<FinanceTransaction, "voidedAt" | "occurredOn">, closedMonths: readonly MonthKey[]): boolean {
  return !t.voidedAt && !isLocked(t.occurredOn, closedMonths);
}

// ---------- Fund form ----------

export interface FundDraft {
  name: string;
  type: FundType;
  source: string;
  entityId: EntityId;
  totalPoisha: number | null;
  startsOn: DayKey;
  endsOn: DayKey;
  status: "active" | "closed";
  code: string;
  projectId: string;
  /** "" for none, "outside" for a PI who is not in Big Brain, or a person id. */
  pi: string;
  piName: string;
  assistantIds: string[];
  /** Monthly salary per RA, by person id; null while blank. */
  assistantSalaries: Record<string, number | null>;
  awardId: string;
  /** Budget per head, keyed by head name. Existing heads keep their ids. */
  heads: { id?: string; name: BudgetHeadName; allocatedPoisha: number | null }[];
}

export type FundErrors = Partial<Record<"name" | "source" | "totalPoisha" | "startsOn" | "endsOn" | "code" | "piName", string>>;

export const OUTSIDE_PI = "outside";

/** A draft from a fund, or an empty grant with the sheet's heads. */
export function fundDraft(fund: Fund | null, today: DayKey): FundDraft {
  if (!fund) {
    return {
      name: "",
      type: "grant",
      source: "",
      entityId: "lab",
      totalPoisha: null,
      startsOn: today,
      endsOn: today,
      status: "active",
      code: "",
      projectId: "",
      pi: "",
      piName: "",
      assistantIds: [],
      assistantSalaries: {},
      awardId: "",
      heads: SHEET_HEADS.map((name) => ({ name, allocatedPoisha: null })),
    };
  }
  return {
    name: fund.name,
    type: fund.type,
    source: fund.source,
    entityId: fund.entityId,
    totalPoisha: fund.totalPoisha,
    startsOn: fund.startsOn,
    endsOn: fund.endsOn,
    status: fund.status,
    code: fund.code ?? "",
    projectId: fund.project?.id ?? "",
    pi: fund.pi ? fund.pi.id : fund.piName ? OUTSIDE_PI : "",
    piName: fund.piName ?? "",
    assistantIds: fund.assistants.map((p) => p.id),
    assistantSalaries: { ...fund.assistantSalaries },
    awardId: fund.awardId ?? "",
    // Existing heads, then a blank row for any sheet category the fund has no head for (added only when filled in).
    heads: [
      ...fund.heads.map((h) => ({ id: h.id, name: h.name, allocatedPoisha: h.allocatedPoisha as number | null })),
      ...SHEET_HEADS.filter((name) => !fund.heads.some((h) => categoryOfHead(h.name) === categoryOfHead(name))).map((name) => ({ name, allocatedPoisha: null })),
    ],
  };
}

export function validateFund(d: FundDraft): FundErrors {
  const errors: FundErrors = {};
  if (d.name.trim().length < 2) errors.name = "Enter the project title, like \"HealthTech remote patient monitoring\".";
  if (!d.source.trim()) errors.source = "Enter the funder or source, like \"ICT Division\".";
  if (d.totalPoisha === null || d.totalPoisha < 0) errors.totalPoisha = "Enter the total award amount, like 2,25,000.";
  if (!d.startsOn) errors.startsOn = "Pick the first day of the project.";
  if (!d.endsOn) errors.endsOn = "Pick the last day of the project.";
  else if (d.startsOn && d.endsOn < d.startsOn) errors.endsOn = "The end date must be on or after the start date.";
  if (d.code.trim() && !/^[A-Za-z0-9]{2,8}$/.test(d.code.trim())) errors.code = "Use 2 to 8 letters or digits, like HT.";
  if (d.pi === OUTSIDE_PI && !d.piName.trim()) errors.piName = "Write the PI's name, or pick someone from Big Brain.";
  return errors;
}

/** Months a fund runs, counting the first and last month: 1 Jan to 31 Dec is 12. */
export function fundMonths(startsOn: DayKey, endsOn: DayKey): number {
  if (!startsOn || !endsOn || endsOn < startsOn) return 0;
  const [y1 = 0, m1 = 1] = startsOn.split("-").map(Number);
  const [y2 = 0, m2 = 1] = endsOn.split("-").map(Number);
  return (y2 - y1) * 12 + (m2 - m1) + 1;
}

/**
 * The salary budget from the RAs' own salaries: their monthly total times the months the fund runs.
 * Null when no RA has a salary set, so the budget stays as it is.
 */
export function raSalaryBudget(d: Pick<FundDraft, "assistantIds" | "assistantSalaries" | "startsOn" | "endsOn">): { monthlyPoisha: number; months: number; totalPoisha: number } | null {
  const set = d.assistantIds.filter(Boolean).map((id) => d.assistantSalaries[id]).filter((v): v is number => typeof v === "number");
  if (set.length === 0) return null;
  const monthlyPoisha = set.reduce((n, v) => n + v, 0);
  const months = fundMonths(d.startsOn, d.endsOn);
  return { monthlyPoisha, months, totalPoisha: monthlyPoisha * months };
}

/** The API body for a draft. Empty budgets count as 0. */
export function fundInputFrom(d: FundDraft): FundInput {
  const salaryBudget = raSalaryBudget(d);
  const personPi = d.pi && d.pi !== OUTSIDE_PI ? d.pi : null;
  return {
    name: d.name.trim(),
    type: d.type,
    source: d.source.trim(),
    entityId: d.entityId,
    totalPoisha: d.totalPoisha ?? 0,
    startsOn: d.startsOn,
    endsOn: d.endsOn,
    status: d.status,
    code: d.code.trim().toUpperCase() || null,
    projectId: d.projectId || null,
    piUserId: personPi,
    piName: d.pi === OUTSIDE_PI ? d.piName.trim() : null,
    assistantIds: d.assistantIds.filter(Boolean),
    // Only for the RAs on the list; a blank salary is sent as null (not set).
    assistantSalaries: Object.fromEntries(d.assistantIds.filter(Boolean).map((id) => [id, d.assistantSalaries[id] ?? null])),
    awardId: d.awardId.trim() || null,
    // New categories left blank are not added; existing ones keep their row. The salary category's
    // budget comes from the RAs' salaries when any is set (see raSalaryBudget).
    heads: d.heads
      .map((h) => (salaryBudget && categoryOfHead(h.name) === "salary" ? { ...h, allocatedPoisha: salaryBudget.totalPoisha } : h))
      .filter((h) => h.id || h.allocatedPoisha !== null)
      .map((h) => ({ ...(h.id ? { id: h.id } : {}), name: h.name, allocatedPoisha: h.allocatedPoisha ?? 0 })),
  };
}

/** "HRPM" from "HealthTech remote patient monitoring": the first letters, up to four. */
export function suggestCode(name: string): string {
  const letters = name
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return letters.slice(0, 4);
}
