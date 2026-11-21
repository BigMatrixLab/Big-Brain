import type { DayKey, EntityId, FinanceTransaction, Fund, FundInput, FundStatus, FundTag, FundType, TransactionStatus } from "@big-brain/types";
import { FUND_CODE_PATTERN, normaliseFundCode } from "@big-brain/shared";

/*
 * Pure helpers for the fund sheet and the fund form (docs/01-product/finance-v2-plan.md).
 * Money stays integer poisha; shares are integer basis points.
 */

export const TAG_LABEL: Record<FundTag, string> = { lab_grant: "Lab grant", company_fund: "Company fund" };
export const FUND_TAGS: FundTag[] = ["lab_grant", "company_fund"];

export const FUND_STATUS_LABEL: Record<FundStatus, string> = { planned: "Planned", active: "Active", closed: "Closed" };

export const REGISTER_STATUS_LABEL: Record<TransactionStatus, string> = { planned: "Planned", pending: "Pending", approved: "Approved", void: "Void" };

export const FUND_TYPE_LABEL: Record<FundType, string> = { grant: "Grant", client: "Client payment", investment: "Investment", internal: "Internal" };

export type TagFilter = "all" | FundTag;

export function matchesTag(fund: Pick<Fund, "tags">, tag: TagFilter): boolean {
  return tag === "all" || fund.tags.includes(tag);
}

/** "Lab grant, Company fund", in a fixed order. */
export function tagsText(tags: readonly FundTag[]): string {
  return FUND_TAGS.filter((t) => tags.includes(t)).map((t) => TAG_LABEL[t]).join(", ");
}

/** The PI's name: the Big Brain person, the outside name, or null. */
export function piText(fund: Pick<Fund, "pi" | "piName">): string | null {
  return fund.pi?.name ?? fund.piName ?? null;
}

// ---------- Register ----------

export interface RegisterFilter {
  /** "all" or a month key. */
  month: string;
  /** "all" or a category id. */
  headId: string;
  status: "all" | TransactionStatus;
  direction: "expense" | "income" | "all";
}

export const REGISTER_DEFAULT: RegisterFilter = { month: "all", headId: "all", status: "all", direction: "expense" };

export function statusOf(t: Pick<FinanceTransaction, "status" | "voidedAt">): TransactionStatus {
  return t.voidedAt ? "void" : t.status;
}

export function filterRegister(rows: readonly FinanceTransaction[], f: RegisterFilter): FinanceTransaction[] {
  return rows.filter(
    (t) =>
      (f.direction === "all" || t.direction === f.direction) &&
      (f.month === "all" || t.occurredOn.startsWith(f.month)) &&
      (f.headId === "all" || t.budgetHeadId === f.headId) &&
      (f.status === "all" || statusOf(t) === f.status),
  );
}

/** Totals for the rows shown: disbursed counts approved expenses; planned and pending wait; void counts for nothing. */
export function registerTotals(rows: readonly FinanceTransaction[]): { disbursedPoisha: number; waitingPoisha: number; incomePoisha: number; rows: number } {
  let disbursedPoisha = 0;
  let waitingPoisha = 0;
  let incomePoisha = 0;
  for (const t of rows) {
    const status = statusOf(t);
    if (status === "void") continue;
    if (t.direction === "income") incomePoisha += status === "approved" ? t.amountPoisha : 0;
    else if (status === "approved") disbursedPoisha += t.amountPoisha;
    else waitingPoisha += t.amountPoisha;
  }
  return { disbursedPoisha, waitingPoisha, incomePoisha, rows: rows.length };
}

/** Sort key for "Expense ID": numbered rows by number, then the rest by date. */
export function expenseSortKey(t: Pick<FinanceTransaction, "expenseNo" | "occurredOn">): string {
  const n = t.expenseNo ? /(\d+)$/.exec(t.expenseNo)?.[1] : undefined;
  return n ? `0${n.padStart(8, "0")}` : `1${t.occurredOn}`;
}

// ---------- Fund form ----------

export interface FundDraft {
  name: string;
  code: string;
  tags: FundTag[];
  entityId: EntityId;
  type: FundType;
  source: string;
  totalPoisha: number | null;
  startsOn: DayKey;
  endsOn: DayKey;
  status: FundStatus;
  projectId: string;
  /** "person" picks a Big Brain PI; "outside" types a name. */
  piMode: "person" | "outside";
  piUserId: string;
  piName: string;
  raIds: string[];
  awardId: string;
}

export type FundErrors = Partial<Record<"name" | "code" | "tags" | "source" | "totalPoisha" | "startsOn" | "endsOn", string>>;

export function emptyFundDraft(): FundDraft {
  return {
    name: "",
    code: "",
    tags: ["lab_grant"],
    entityId: "lab",
    type: "grant",
    source: "",
    totalPoisha: null,
    startsOn: "",
    endsOn: "",
    status: "active",
    projectId: "",
    piMode: "person",
    piUserId: "",
    piName: "",
    raIds: [],
    awardId: "",
  };
}

export function draftFromFund(f: Fund): FundDraft {
  return {
    name: f.name,
    code: f.code ?? "",
    tags: [...f.tags],
    entityId: f.entityId,
    type: f.type,
    source: f.source,
    totalPoisha: f.totalPoisha,
    startsOn: f.startsOn,
    endsOn: f.endsOn,
    status: f.status,
    projectId: f.project?.id ?? "",
    piMode: !f.pi && f.piName ? "outside" : "person",
    piUserId: f.pi?.id ?? "",
    piName: f.piName ?? "",
    raIds: f.ras.map((r) => r.id),
    awardId: f.awardId ?? "",
  };
}

export function validateFundDraft(d: FundDraft): FundErrors {
  const e: FundErrors = {};
  if (d.name.trim().length < 3) e.name = "Write the project title, like HealthTech remote monitoring.";
  if (!FUND_CODE_PATTERN.test(normaliseFundCode(d.code))) e.code = "Use 2 to 8 letters or digits, starting with a letter, like HT.";
  if (d.tags.length === 0) e.tags = "Tag the fund as a Lab grant, a Company fund or both.";
  if (!d.source.trim()) e.source = "Name the funder or source, like NIH research grant.";
  if (d.totalPoisha === null || d.totalPoisha < 0) e.totalPoisha = "Enter the total award, like 2,25,000.";
  if (!d.startsOn) e.startsOn = "Pick the first day of the project.";
  if (!d.endsOn) e.endsOn = "Pick the last day of the project.";
  else if (d.startsOn && d.endsOn < d.startsOn) e.endsOn = "Pick an end date on or after the start date.";
  return e;
}

export function toFundInput(d: FundDraft): FundInput {
  return {
    name: d.name.trim(),
    code: normaliseFundCode(d.code),
    tags: FUND_TAGS.filter((t) => d.tags.includes(t)),
    entityId: d.entityId,
    type: d.type,
    source: d.source.trim(),
    totalPoisha: d.totalPoisha ?? 0,
    startsOn: d.startsOn,
    endsOn: d.endsOn,
    status: d.status,
    projectId: d.projectId || null,
    piUserId: d.piMode === "person" ? d.piUserId || null : null,
    piName: d.piMode === "outside" ? d.piName.trim() || null : null,
    raIds: d.raIds,
    awardId: d.awardId.trim() || null,
  };
}

const DAY_MS = 86_400_000;

/**
 * Share of the fund's duration gone by `today` (a Dhaka day key), 0 to 100: where spending
 * would be if it ran evenly. The start and end days both count. Null when the dates are unusable.
 */
export function fundPace(fund: Pick<Fund, "startsOn" | "endsOn">, today: DayKey | string): number | null {
  const start = Date.parse(`${fund.startsOn}T00:00:00Z`);
  const end = Date.parse(`${fund.endsOn}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || Number.isNaN(now) || end < start) return null;
  const elapsed = (now - start + DAY_MS) / (end - start + DAY_MS);
  return Math.round(Math.min(1, Math.max(0, elapsed)) * 1000) / 10;
}
