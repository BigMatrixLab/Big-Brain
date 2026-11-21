import type {
  BudgetHeadName,
  DayKey,
  EntityId,
  ExpenseRequest,
  ExpenseRequestFormOptions,
  ExpenseRequestInput,
  ExpenseRequestQuery,
  ExpenseRequestStatus,
  FinanceBudgetHead,
  FinanceEntityFilter,
  FinanceFile,
  FinanceMonth,
  FinanceOverview,
  FinanceOverviewQuery,
  FinanceTransaction,
  Fund,
  FundCategoryInput,
  FundCreateInput,
  FinanceExportRecord,
  FundExport,
  FundInput,
  FundSheet,
  FundType,
  MarkPaidInput,
  MonthKey,
  Payslip,
  PersonRef,
  SalaryLine,
  SalaryMonth,
  TransactionInput,
} from "@big-brain/types";
import { categoryBreakdown, dhakaDayKey, formatTaka, matchesPortfolioFilter, portfolioKeyFigures, portfolioRow, portfolioTotals } from "@big-brain/shared";
import type { Http } from "../http";
import { qs } from "../http";
import { uploadFile } from "../files";
import { rememberBlob } from "../mock/blobs";
import { FIXTURE_NOW, people, personRef, projectSeeds } from "../mock/fixtures";
import { conflict, hasLevel, invalid, mockList, mockRead, mockWrite, newId, notFound, nowIso, requireLevel, viewer } from "../mock/transport";
import { ApiError } from "../errors";
import {
  addCategoryIn,
  counts,
  createFundIn,
  EARLIER_CLOSED_MONTHS,
  FUND_HEADERS,
  fundHeader,
  healthTechSeed,
  numberRegister,
  registerFields,
  removeCategoryIn,
  sheetSummary,
  updateCategoryIn,
  updateFundIn,
  type FundStoreRow,
  type HeadRow,
} from "./finance-funds";

export type { HeadRow } from "./finance-funds";

/**
 * Finance. Superadmins have full access; everyone else (Member and Admin)
 * sees only their own expense requests and salary (feature plan, Finance).
 *
 * Audit: the server writes an `audit_log` row for every finance change
 * (transactions, months, request decisions, payments) and for every view of
 * finance records: overview, fund sheets, exports, other people's requests
 * and payslips. Viewing your own requests or salary is not audited.
 * Closed months: any change dated in a closed month is refused with 409 `conflict`.
 */
export interface FinanceApi {
  /** Superadmin. Portfolio view (key figures, master table, category breakdown) and the last six months, filtered by entity, fund tag and shown status. Audited view. */
  overview(query?: FinanceOverviewQuery): Promise<FinanceOverview>;
  /** Superadmin. Funds with their budget heads and totals. Audited view. */
  funds(query?: { entity?: FinanceEntityFilter }): Promise<Fund[]>;
  /** Superadmin. One fund's sheet: totals, heads and every transaction, voided ones included. Audited view. */
  fund(id: string): Promise<FundSheet>;
  /** Superadmin. Creates a fund; a Lab grant without categories gets the sheet's five. Audited. */
  createFund(input: FundCreateInput): Promise<Fund>;
  /** Superadmin. Edits a fund's header, tags, PI, RAs and total. History keeps the old values. */
  updateFund(id: string, input: FundInput): Promise<Fund>;
  /** Superadmin. Adds a category (budget head) with an optional limit. */
  addCategory(fundId: string, input: FundCategoryInput): Promise<Fund>;
  /** Superadmin. Renames a category or changes its limit. */
  updateCategory(fundId: string, categoryId: string, input: FundCategoryInput): Promise<Fund>;
  /** Superadmin. Removes a category (soft): expenses filed under it keep it. */
  removeCategory(fundId: string, categoryId: string): Promise<Fund>;
  /** Superadmin. Adds income or an expense. Refused in a closed month. */
  addTransaction(fundId: string, input: TransactionInput): Promise<FinanceTransaction>;
  /** Superadmin. Changes a transaction; history keeps the old values. Refused when the old or new date is in a closed month. */
  updateTransaction(id: string, input: TransactionInput): Promise<FinanceTransaction>;
  /** Superadmin. Voids a transaction (never deleted): it stays on the sheet and counts for nothing. Refused in a closed month. */
  voidTransaction(id: string, reason: string): Promise<FinanceTransaction>;
  /** Superadmin. The last six months, oldest first. */
  months(): Promise<FinanceMonth[]>;
  /** Superadmin. Closes an ended month. Earlier months must be closed first. */
  closeMonth(month: MonthKey): Promise<FinanceMonth>;
  /** Superadmin. Reopens a closed month; the reason is kept and audited. */
  reopenMonth(month: MonthKey, reason: string): Promise<FinanceMonth>;
  /** Superadmin. The fund sheet as CSV for funders; the page downloads it. Audited. */
  exportFund(id: string): Promise<FundExport>;
  /** Superadmin. Records an Excel or PDF export the browser built, for the audit log. The file never reaches the server. */
  recordExport(input: FinanceExportRecord): Promise<void>;

  /** The signed-in person's expense requests, newest first. */
  myRequests(): Promise<ExpenseRequest[]>;
  /** Superadmin. Every request, pending first, then newest. Audited view. */
  allRequests(query?: ExpenseRequestQuery): Promise<ExpenseRequest[]>;
  /** Own request, or any request for a Superadmin. Others get not_found. */
  getRequest(id: string): Promise<ExpenseRequest>;
  /** Projects and budget heads the request form may offer the signed-in person. */
  requestFormOptions(): Promise<ExpenseRequestFormOptions>;
  submitRequest(input: ExpenseRequestInput): Promise<ExpenseRequest>;
  /** Superadmin, not the requester. Pending only. */
  approveRequest(id: string): Promise<ExpenseRequest>;
  /** Superadmin. Pending only; the reason is shown to the requester. */
  rejectRequest(id: string, reason: string): Promise<ExpenseRequest>;
  /** Superadmin. Approved only. Records the expense in the fund and head, dated today. */
  markPaid(id: string, input: MarkPaidInput): Promise<ExpenseRequest>;
  /** The requester withdraws a pending request. Soft delete; `restoreRequest` undoes it. */
  withdrawRequest(id: string): Promise<void>;
  restoreRequest(id: string): Promise<ExpenseRequest>;

  /** The signed-in person's salary months, newest first. Private: never logged. */
  mySalary(): Promise<SalaryMonth[]>;
  /** One of the signed-in person's payslips. */
  payslip(id: string): Promise<Payslip>;
}

// ---------- Pure rules (shared by the mock and tests) ----------

/** "2026-10" for "2026-10-14". */
export function monthOfDay(day: DayKey): MonthKey {
  return day.slice(0, 7);
}

/** Month key shifted by `delta` months. */
export function shiftMonth(month: MonthKey, delta: number): MonthKey {
  const [y = "2026", m = "1"] = month.split("-");
  const index = Number(y) * 12 + (Number(m) - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** "October 2026". */
export function monthName(month: MonthKey): string {
  const [y = "", m = "1"] = month.split("-");
  const name = new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(Number(y), Number(m) - 1, 1)));
  return `${name} ${y}`;
}

/** True when the day falls in a closed month. */
export function isDayLocked(day: DayKey, closedMonths: readonly MonthKey[]): boolean {
  return closedMonths.includes(monthOfDay(day));
}

/** Sum of amounts for transactions that count (approved, not voided). */
export function sumPoisha(rows: readonly (Pick<FinanceTransaction, "amountPoisha" | "voidedAt"> & { status?: string })[]): number {
  return rows.reduce((total, row) => (counts(row) ? total + row.amountPoisha : total), 0);
}

type Countable = Pick<FinanceTransaction, "fundId" | "direction" | "budgetHeadId" | "amountPoisha" | "voidedAt"> & { status?: string };

/** Allocated, spent and remaining for one head. Remaining is negative when over budget, null without a limit. */
export function headTotals(head: { id: string; allocatedPoisha: number | null }, transactions: readonly Countable[]): { spentPoisha: number; remainingPoisha: number | null } {
  const spentPoisha = sumPoisha(transactions.filter((t) => t.direction === "expense" && t.budgetHeadId === head.id));
  return { spentPoisha, remainingPoisha: head.allocatedPoisha === null ? null : head.allocatedPoisha - spentPoisha };
}

/** Received, spent and balance for a fund. */
export function fundTotals(fundId: string, transactions: readonly Countable[]): { receivedPoisha: number; spentPoisha: number; balancePoisha: number } {
  const own = transactions.filter((t) => t.fundId === fundId);
  const receivedPoisha = sumPoisha(own.filter((t) => t.direction === "income"));
  const spentPoisha = sumPoisha(own.filter((t) => t.direction === "expense"));
  return { receivedPoisha, spentPoisha, balancePoisha: receivedPoisha - spentPoisha };
}

/** Latest month such that it and every earlier listed month are closed. */
export function closedThroughOf(months: readonly Pick<FinanceMonth, "month" | "status">[]): MonthKey | null {
  let through: MonthKey | null = null;
  for (const m of [...months].sort((a, b) => a.month.localeCompare(b.month))) {
    if (m.status !== "closed") break;
    through = m.month;
  }
  return through;
}

export type RequestAction = "approve" | "reject" | "markPaid" | "withdraw";

/** Which status an action moves a request to, or null when it is not allowed from `status`. */
export function nextRequestStatus(status: ExpenseRequestStatus, action: RequestAction): ExpenseRequestStatus | "withdrawn" | null {
  if (action === "approve") return status === "pending" ? "approved" : null;
  if (action === "reject") return status === "pending" ? "rejected" : null;
  if (action === "markPaid") return status === "approved" ? "paid" : null;
  return status === "pending" ? "withdrawn" : null;
}

const STATUS_WORD: Record<ExpenseRequestStatus, string> = { pending: "pending", approved: "approved", rejected: "rejected", paid: "paid" };

function csvCell(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/** Plain taka with two decimals for spreadsheets: 125000.50. */
function csvAmount(poisha: number): string {
  return formatTaka(poisha, { symbol: false }).replace(/,/g, "");
}

/** The fund sheet as CSV. Voided rows are listed but left out of the totals. */
export function fundCsv(sheet: FundSheet): string {
  const header = ["Date", "Type", "Budget head", "Description", "Paid to or from", "Project", "Entered by", "Amount (BDT)", "Status"];
  const rows = [...sheet.transactions]
    .sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.createdAt.localeCompare(b.createdAt))
    .map((t) => [
      t.occurredOn,
      t.direction === "income" ? "Income" : "Expense",
      t.budgetHeadName ?? "",
      t.description,
      t.counterparty ?? "",
      t.project?.name ?? "",
      t.createdBy.name,
      csvAmount(t.direction === "income" ? t.amountPoisha : -t.amountPoisha),
      t.voidedAt ? "Voided" : isDayLocked(t.occurredOn, sheet.closedMonths) ? "Closed month" : "Open",
    ]);
  const f = sheet.fund;
  const totals = [
    ["", "", "", "Total received", "", "", "", csvAmount(f.receivedPoisha), ""],
    ["", "", "", "Total spent", "", "", "", csvAmount(-f.spentPoisha), ""],
    ["", "", "", "Balance", "", "", "", csvAmount(f.balancePoisha), ""],
  ];
  return [header, ...rows, ...totals].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

// ---------- Mock data ----------

/** "Today" for the mock's rules, in Dhaka: Wed 18 Nov 2026. */
export const MOCK_TODAY: DayKey = dhakaDayKey(FIXTURE_NOW);

/** The latest day a date may be: the fixture day, or the real Dhaka day once the clock passes it (forms default to the real today). */
function latestAllowedDay(): DayKey {
  const real = dhakaDayKey(Date.now());
  return real > MOCK_TODAY ? real : MOCK_TODAY;
}
const CURRENT_MONTH: MonthKey = monthOfDay(MOCK_TODAY);
/** The six months the overview covers, oldest first: Jun to Nov 2026. */
const WINDOW: MonthKey[] = Array.from({ length: 6 }, (_, i) => shiftMonth(CURRENT_MONTH, i - 5));

const lakh = (n: number) => Math.round(n * 1_00_000 * 100);
const taka = (n: number) => Math.round(n * 100);

interface FundSeed {
  id: string;
  name: string;
  type: FundType;
  source: string;
  entityId: EntityId;
  total: number;
  startsOn: DayKey;
  endsOn: DayKey;
  heads: [BudgetHeadName, number][];
}

const FUND_SEEDS: FundSeed[] = [
  {
    id: "fund_sol_operating",
    name: "Solutions operating fund",
    type: "internal",
    source: "Client receipts and retained earnings",
    entityId: "solutions",
    total: lakh(60),
    startsOn: "2026-01-01",
    endsOn: "2026-12-31",
    heads: [["Salary", lakh(36)], ["Software", lakh(4)], ["Office", lakh(7.5)], ["Travel", lakh(2.5)], ["Equipment", lakh(6)]],
  },
  {
    id: "fund_sol_delta",
    name: "Client payment, Delta Clinic portal",
    type: "client",
    source: "Delta Clinic Ltd, milestone payments",
    entityId: "solutions",
    total: lakh(18),
    startsOn: "2026-05-01",
    endsOn: "2027-02-28",
    heads: [["Salary", lakh(10)], ["Software", lakh(1.4)], ["Travel", lakh(1.2)], ["Equipment", lakh(2.5)]],
  },
  {
    id: "fund_lab_grant",
    name: "Lab research grant 2026",
    type: "grant",
    source: "ICT Division innovation grant",
    entityId: "lab",
    total: lakh(45),
    startsOn: "2026-01-01",
    endsOn: "2026-12-31",
    heads: [["Salary", lakh(20)], ["Equipment", lakh(12)], ["Field work", lakh(6)], ["Travel", lakh(3.4)]],
  },
  {
    id: "fund_lab_seed",
    name: "Lab seed investment",
    type: "investment",
    source: "Big-Matrix board, internal investment",
    entityId: "lab",
    total: lakh(25),
    startsOn: "2026-04-01",
    endsOn: "2027-03-31",
    heads: [["Equipment", lakh(10)], ["Software", lakh(4)], ["Office", lakh(3)], ["Field work", lakh(4)]],
  },
];

/** Monthly spend per head in taka, Jun to Nov, and the line each month uses. */
const SPEND: Record<string, Partial<Record<BudgetHeadName, { amounts: number[]; lines: [string, string | null][] }>>> = {
  fund_sol_operating: {
    Salary: { amounts: [4_10_000, 4_10_000, 4_25_000, 4_25_000, 4_25_000, 0], lines: [["Salaries", "Staff payroll"]] },
    Software: { amounts: [52_400, 54_100, 58_900, 61_250.5, 64_300, 71_800], lines: [["Cloud hosting and code hosting", "Padma Cloud Hosting"], ["Design tool licences", "Rupsha Software Supply"]] },
    Office: { amounts: [96_000, 98_500, 1_02_000, 99_800, 1_04_200, 61_000], lines: [["Office rent share, Banani", "Karim Properties"], ["Internet and electricity", "Meghna Utilities"], ["Stationery and printer toner", "Karnaphuli Stationers"]] },
    Travel: { amounts: [18_200, 9_800, 31_500, 22_400, 41_600, 12_900], lines: [["Client visits, CNG and ride fares", null], ["Train to Chattogram for client workshop", "Surma Transport"]] },
    Equipment: { amounts: [0, 1_45_000, 0, 62_000, 0, 1_18_500], lines: [["Laptops for new developers", "Agargaon Electronics"], ["Test phones for Ledger Mobile", "Agargaon Electronics"]] },
  },
  fund_sol_delta: {
    Salary: { amounts: [1_40_000, 1_40_000, 1_40_000, 1_40_000, 1_40_000, 0], lines: [["Salaries charged to the Delta project", "Staff payroll"]] },
    Software: { amounts: [21_000, 23_500, 24_800, 26_400, 27_900, 18_600], lines: [["Hosting for the clinic portal", "Padma Cloud Hosting"], ["SMS gateway credits", "Bijoy SMS Gateway"]] },
    Travel: { amounts: [6_400, 11_200, 8_900, 14_700, 16_300, 4_800], lines: [["Site visits to Delta Clinic, Mirpur", null]] },
    Equipment: { amounts: [0, 0, 84_000, 0, 0, 0], lines: [["Reception tablets for the clinic", "Agargaon Electronics"]] },
  },
  fund_lab_grant: {
    Salary: { amounts: [2_90_000, 2_90_000, 2_90_000, 2_90_000, 2_90_000, 0], lines: [["Research staff salaries", "Staff payroll"]] },
    Equipment: { amounts: [1_85_000, 2_40_000, 0, 1_60_000, 2_95_000, 1_76_400], lines: [["Soil moisture sensors, 20 units", "Rupsha Electronics"], ["Raspberry Pi kits and enclosures", "Rupsha Electronics"], ["Field laptop for data collection", "Agargaon Electronics"]] },
    "Field work": { amounts: [42_000, 88_500, 1_12_000, 96_300, 1_24_800, 38_200], lines: [["Boat hire for haor survey, Sunamganj", "Meghna Field Services"], ["Field assistant honorarium", null], ["Sample collection kits", "Lalbagh Lab Supplies"]] },
    Travel: { amounts: [34_500, 52_200, 61_800, 48_600, 70_400, 42_900], lines: [["Bus fares to Sylhet field site", "Surma Transport"], ["Hotel nights during sensor install", "Hotel Shapla, Sylhet"]] },
  },
  fund_lab_seed: {
    Equipment: { amounts: [0, 1_25_000, 0, 2_10_000, 0, 95_000], lines: [["GPU workstation for NLP training", "Agargaon Electronics"], ["External drives for the corpus", "Rupsha Electronics"]] },
    Software: { amounts: [38_000, 41_500, 44_800, 46_200, 49_900, 52_300], lines: [["GPU cloud hours", "Padma Cloud Hosting"], ["Annotation tool licences", "Rupsha Software Supply"]] },
    Office: { amounts: [22_000, 22_000, 24_500, 24_500, 24_500, 24_500], lines: [["Lab room rent share", "Karim Properties"]] },
    "Field work": { amounts: [0, 36_000, 52_500, 0, 64_000, 28_400], lines: [["Speech recording sessions, Rajshahi", "Padma Field Services"], ["Transcriber honorarium", null]] },
  },
};

/** Income per fund: [month index in WINDOW, day, taka, description, from]. */
const INCOME: Record<string, [number, number, number, string, string][]> = {
  fund_sol_operating: [
    [0, 1, 18_00_000, "Opening balance carried from May", "Carried forward"],
    [1, 8, 6_50_000, "Scriptor licence fees, quarter 3", "Scriptor customers"],
    [3, 9, 7_20_000, "Ledger Mobile milestone 2", "Ledger Mobile client"],
    [4, 6, 6_80_000, "Scriptor licence fees, quarter 4", "Scriptor customers"],
    [5, 10, 2_40_000, "Scriptor support retainer, November", "Scriptor customers"],
  ],
  fund_sol_delta: [
    [0, 4, 6_00_000, "Milestone 1, signed scope", "Delta Clinic Ltd"],
    [2, 12, 6_00_000, "Milestone 2, patient portal beta", "Delta Clinic Ltd"],
  ],
  fund_lab_grant: [
    [0, 1, 6_00_000, "Opening balance carried from May", "Carried forward"],
    [0, 2, 15_00_000, "Grant instalment 2 of 3", "ICT Division"],
    [3, 15, 15_00_000, "Grant instalment 3 of 3", "ICT Division"],
  ],
  fund_lab_seed: [
    [0, 3, 12_50_000, "Seed investment, first tranche", "Big-Matrix board"],
    [4, 5, 7_50_000, "Seed investment, second tranche", "Big-Matrix board"],
  ],
};

const PROJECT_FOR_FUND: Record<string, string | null> = {
  fund_sol_operating: null,
  fund_sol_delta: null,
  fund_lab_grant: "prj_monsoon",
  fund_lab_seed: "prj_bangla_nlp",
};

function projectRef(id: string | null | undefined): { id: string; name: string } | null {
  if (!id) return null;
  const p = projectSeeds.find((x) => x.id === id);
  return p ? { id: p.id, name: p.name } : null;
}

function dayIn(month: MonthKey, day: number): DayKey {
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** UTC timestamp for a Dhaka day at a given hour. */
export function stamp(day: DayKey, hour = 11): string {
  return new Date(Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00+06:00`)).toISOString();
}

/** Keeps a picked file's bytes in memory (mock mode) and drops the Blob from the stored record. */
function mockReceipt(receipt: FinanceFile | null | undefined): FinanceFile | null {
  if (!receipt) return null;
  const { file, ...stored } = receipt;
  return file ? { ...stored, fileId: rememberBlob(file) } : stored;
}

function receiptFor(description: string, i: number): FinanceFile {
  const slug = description.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28);
  return i % 3 === 0
    ? { name: `${slug}.pdf`, sizeBytes: 180_000 + i * 7_919, contentType: "application/pdf" }
    : { name: `${slug}.jpg`, sizeBytes: 640_000 + i * 13_331, contentType: "image/jpeg" };
}

export interface RequestRow extends ExpenseRequest {
  withdrawnAt: string | null;
}

export interface MonthRow {
  month: MonthKey;
  status: "open" | "closed";
  closedAt: string | null;
  closedBy: PersonRef | null;
  reopenedAt: string | null;
  reopenedBy: PersonRef | null;
  reopenReason: string | null;
}

export interface FinanceStore {
  funds: FundStoreRow[];
  heads: HeadRow[];
  transactions: FinanceTransaction[];
  months: MonthRow[];
  /** Closed months before the overview's six, with no month row of their own in the mock. */
  closedBefore: MonthKey[];
  requests: RequestRow[];
  nextReference: number;
}

/** Register fields a seeded row starts with; numberRegister fills numbers in later. */
const SEED_REGISTER = { expenseNo: null, receiptRef: null, payee: null, status: "approved" } as const;

function headId(fundId: string, name: BudgetHeadName): string {
  return `head_${fundId.replace(/^fund_/, "")}_${name.toLowerCase().replace(/\s+/g, "_")}`;
}

function seedTransactions(heads: HeadRow[]): FinanceTransaction[] {
  const tanvir = personRef("usr_tanvir");
  const rafi = personRef("usr_rafi");
  const out: FinanceTransaction[] = [];
  let n = 0;
  const push = (t: Omit<FinanceTransaction, "id" | "createdAt" | "voidedAt" | "voidedBy" | "voidReason" | "expenseRequestId" | "createdBy" | "expenseNo" | "receiptRef" | "payee" | "status"> & { createdBy?: PersonRef }) => {
    n += 1;
    out.push({
      ...SEED_REGISTER,
      id: `txn_${String(n).padStart(4, "0")}`,
      createdAt: stamp(t.occurredOn, 15),
      createdBy: t.createdBy ?? (n % 4 === 0 ? rafi : tanvir),
      expenseRequestId: null,
      voidedAt: null,
      voidedBy: null,
      voidReason: null,
      ...t,
    });
  };
  for (const [fundId, entries] of Object.entries(INCOME)) {
    for (const [mi, day, amount, description, from] of entries) {
      const month = WINDOW[mi] ?? CURRENT_MONTH;
      push({ fundId, direction: "income", occurredOn: dayIn(month, day), budgetHeadId: null, budgetHeadName: null, description, counterparty: from, amountPoisha: taka(amount), project: null, receipt: { name: `${description.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24)}-advice.pdf`, sizeBytes: 220_000, contentType: "application/pdf" }, createdBy: tanvir });
    }
  }
  for (const [fundId, byHead] of Object.entries(SPEND)) {
    for (const [name, plan] of Object.entries(byHead) as [BudgetHeadName, { amounts: number[]; lines: [string, string | null][] }][]) {
      const head = heads.find((h) => h.fundId === fundId && h.name === name);
      if (!head) continue;
      plan.amounts.forEach((amount, mi) => {
        if (amount <= 0) return;
        const month = WINDOW[mi] ?? CURRENT_MONTH;
        // Never after "today" in the current month.
        const day = month === CURRENT_MONTH ? Math.min(4 + ((mi * 3 + name.length) % 12), Number(MOCK_TODAY.slice(8))) : 3 + ((mi * 5 + name.length * 2) % 24);
        const [line, payee] = plan.lines[mi % plan.lines.length] ?? ["Expense", null];
        const description = name === "Salary" ? `${line}, ${monthName(month)}` : line;
        push({
          fundId,
          direction: "expense",
          occurredOn: dayIn(month, day),
          budgetHeadId: head.id,
          budgetHeadName: name,
          description,
          counterparty: payee,
          amountPoisha: taka(amount),
          project: projectRef(PROJECT_FOR_FUND[fundId]),
          receipt: name === "Salary" ? null : receiptFor(description, n),
        });
      });
    }
  }
  // A duplicate bill found and voided in August (why August was reopened once).
  const travel = heads.find((h) => h.fundId === "fund_lab_grant" && h.name === "Travel");
  if (travel) {
    push({ fundId: "fund_lab_grant", direction: "expense", occurredOn: dayIn(WINDOW[2] ?? CURRENT_MONTH, 21), budgetHeadId: travel.id, budgetHeadName: "Travel", description: "Bus fares to Sylhet field site", counterparty: "Surma Transport", amountPoisha: taka(18_400), project: projectRef("prj_monsoon"), receipt: receiptFor("bus fares duplicate", 7) });
    const dup = out[out.length - 1];
    if (dup) {
      dup.voidedAt = stamp(dayIn(WINDOW[3] ?? CURRENT_MONTH, 2), 12);
      dup.voidedBy = tanvir;
      dup.voidReason = "Duplicate of the bill entered on the 13th.";
      dup.status = "void";
    }
  }
  return out;
}

type RequestSeed = [id: number, requester: string, purpose: string, amountTaka: number, expenseDate: DayKey, project: string | null, head: BudgetHeadName | null, status: ExpenseRequestStatus, extra?: { reason?: string; payFund?: string; daysToDecide?: number }];

const REQUEST_SEEDS: RequestSeed[] = [
  [168, "usr_nadia", "Sample bottles and labels", 2_350, "2026-06-11", "prj_monsoon", "Field work", "paid", { payFund: "fund_lab_grant" }],
  [171, "usr_karim", "Printing for client workshop", 4_800, "2026-07-08", "prj_scriptor", "Office", "paid", { payFund: "fund_sol_operating" }],
  [174, "usr_ayesha", "Train to Sylhet for sensor install", 6_900, "2026-08-17", "prj_monsoon", "Travel", "paid", { payFund: "fund_lab_grant" }],
  [176, "usr_misbah", "CNG fares for the Scriptor client demo", 1_850, "2026-09-14", "prj_scriptor", "Travel", "paid", { payFund: "fund_sol_operating" }],
  [179, "usr_farhan", "USB-C hubs for the test bench", 7_450, "2026-09-28", "prj_scriptor", "Equipment", "paid", { payFund: "fund_sol_operating" }],
  [181, "usr_misbah", "Phones and tablets for testing", 45_000, "2026-11-10", "prj_ledger", null, "rejected", { reason: "Please split it by budget head." }],
  [184, "usr_tahmina", "Annotator snacks for recording day", 3_200.5, "2026-10-22", "prj_bangla_nlp", "Field work", "rejected", { reason: "Snacks come from the office budget. Ask Sadia to order them." }],
  [190, "usr_rafi", "Taxi to the ICT Division meeting", 1_260, "2026-10-29", "prj_monsoon", "Travel", "paid", { payFund: "fund_lab_grant" }],
  [196, "usr_imran", "Domain renewal for staging", 2_980, "2026-11-04", "prj_scriptor", "Software", "approved"],
  [198, "usr_misbah", "Figma seat for one month", 3_200, "2026-11-09", "prj_scriptor", "Software", "approved"],
  [201, "usr_nadia", "Bus fares to Sunamganj", 2_640, "2026-11-12", "prj_monsoon", "Travel", "pending"],
  [202, "usr_farhan", "Load testing tool, one month", 8_750, "2026-11-13", "prj_scriptor", "Software", "pending"],
  [204, "usr_ayesha", "Lab reagents", 12_500, "2026-11-16", "prj_monsoon", "Equipment", "pending"],
  [205, "usr_misbah", "Lunch for the Ledger Mobile user test", 4_150, "2026-11-17", "prj_ledger", "Office", "pending"],
];

function entityOfPerson(id: string): EntityId {
  return people.find((p) => p.id === id)?.entityIds[0] ?? "solutions";
}

function seedRequests(heads: HeadRow[], funds: FinanceStore["funds"], transactions: FinanceTransaction[]): RequestRow[] {
  const tanvir = personRef("usr_tanvir");
  return REQUEST_SEEDS.map(([num, requesterId, purpose, amount, expenseDate, projectId, head, status, extra = {}]) => {
    const project = projectRef(projectId);
    const seed = projectSeeds.find((p) => p.id === projectId);
    const submitted = stamp(expenseDate, 17);
    const decided = status === "pending" ? null : stamp(addDays(expenseDate, extra.daysToDecide ?? 1), 12);
    const row: RequestRow = {
      id: `exp_${num}`,
      reference: `EXP-${String(num).padStart(4, "0")}`,
      purpose,
      amountPoisha: taka(amount),
      expenseDate,
      submittedAt: submitted,
      requester: personRef(requesterId),
      entityId: (seed?.entityId as EntityId | undefined) ?? entityOfPerson(requesterId),
      project,
      suggestedHead: head,
      receipt: receiptFor(purpose, num),
      status,
      decidedBy: decided ? tanvir : null,
      decidedAt: decided,
      rejectionReason: extra.reason ?? null,
      paidAt: null,
      paidFrom: null,
      transactionId: null,
      withdrawnAt: null,
    };
    if (status === "paid" && extra.payFund) {
      const fund = funds.find((f) => f.id === extra.payFund);
      const h = heads.find((x) => x.fundId === extra.payFund && x.name === head);
      if (fund && h) {
        const paidOn = addDays(expenseDate, 3);
        const txn: FinanceTransaction = {
          ...SEED_REGISTER,
          id: `txn_req_${num}`,
          fundId: fund.id,
          direction: "expense",
          occurredOn: paidOn,
          budgetHeadId: h.id,
          budgetHeadName: h.name,
          description: `${row.reference} ${purpose}`,
          counterparty: row.requester.name,
          amountPoisha: row.amountPoisha,
          project,
          receipt: row.receipt,
          createdBy: tanvir,
          createdAt: stamp(paidOn, 16),
          expenseRequestId: row.id,
          voidedAt: null,
          voidedBy: null,
          voidReason: null,
        };
        transactions.push(txn);
        row.paidAt = txn.createdAt;
        row.paidFrom = { fundId: fund.id, fundName: fund.name, budgetHeadId: h.id, budgetHeadName: h.name };
        row.transactionId = txn.id;
      }
    }
    return row;
  });
}

function addDays(day: DayKey, days: number): DayKey {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function seedMonths(): MonthRow[] {
  const tanvir = personRef("usr_tanvir");
  return WINDOW.map((month, i) => {
    const closed = i < 4; // Jun to Sep closed; October ended but open; November is the current month.
    const next = shiftMonth(month, 1);
    return {
      month,
      status: closed ? "closed" : "open",
      closedAt: closed ? stamp(dayIn(next, i === 2 ? 9 : 5), 18) : null,
      closedBy: closed ? tanvir : null,
      reopenedAt: i === 2 ? stamp(dayIn(next, 2), 12) : null,
      reopenedBy: i === 2 ? tanvir : null,
      reopenReason: i === 2 ? "Void a duplicated travel bill." : null,
    };
  });
}

export function createStore(): FinanceStore {
  const blank = { code: null, tags: [], status: "active", piUserId: null, piName: null, raIds: [], awardId: null, projectId: null } as const;
  const funds: FundStoreRow[] = FUND_SEEDS.map(({ heads: _heads, total, ...rest }) => ({ ...rest, totalPoisha: total, ...blank, ...FUND_HEADERS[rest.id], tags: [...(FUND_HEADERS[rest.id]?.tags ?? [])], raIds: [...(FUND_HEADERS[rest.id]?.raIds ?? [])] }));
  const heads: HeadRow[] = FUND_SEEDS.flatMap((f) => f.heads.map(([name, allocated], position) => ({ id: headId(f.id, name), fundId: f.id, name, allocatedPoisha: allocated, position, removed: false })));
  const transactions = seedTransactions(heads);
  const requests = seedRequests(heads, funds, transactions);
  const grant = healthTechSeed();
  funds.push(grant.fund);
  heads.push(...grant.heads);
  transactions.push(...grant.transactions);
  numberRegister(funds, transactions);
  return { funds, heads, transactions, months: seedMonths(), closedBefore: [...EARLIER_CLOSED_MONTHS], requests, nextReference: 206 };
}

let store: FinanceStore | null = null;

function db(): FinanceStore {
  store ??= createStore();
  return store;
}

/** The finance mock's store, for the payroll mock (./payroll.ts), which files salary expenses in it. */
export function mockFinanceStore(): FinanceStore {
  return db();
}

/** Closed months in the finance mock, for the payroll mock. */
export function mockClosedMonths(): MonthKey[] {
  return closedMonths();
}

/** Puts the finance mock back to its fixtures, for tests. */
export function resetMockFinance(): void {
  store = null;
}

const SUPERADMIN_ONLY = "Finance records are limited to Superadmins. You can see your own requests and salary.";

function closedMonths(): MonthKey[] {
  return [...db().closedBefore, ...db().months.filter((m) => m.status === "closed").map((m) => m.month)];
}

function refuseIfClosed(day: DayKey): void {
  const month = monthOfDay(day);
  if (closedMonths().includes(month)) conflict(`${monthName(month)} is closed. A Superadmin must reopen it before its numbers can change.`);
}

function toHead(row: HeadRow): FinanceBudgetHead {
  return { id: row.id, fundId: row.fundId, name: row.name, allocatedPoisha: row.allocatedPoisha, ...headTotals(row, db().transactions) };
}

function toFund(row: FundStoreRow): Fund {
  const s = db();
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    source: row.source,
    entityId: row.entityId,
    totalPoisha: row.totalPoisha,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    ...fundTotals(row.id, s.transactions),
    heads: s.heads.filter((h) => h.fundId === row.id && !h.removed).sort((a, b) => a.position - b.position).map(toHead),
    ...fundHeader(row, MOCK_TODAY),
  };
}

function fundRow(id: string) {
  return db().funds.find((f) => f.id === id) ?? notFound("That fund");
}

function matchesEntity(entityId: EntityId, entity: FinanceEntityFilter | undefined): boolean {
  return !entity || entity === "all" || entity === entityId;
}

function toMonth(row: MonthRow, fundIds: readonly string[]): FinanceMonth {
  const inMonth = db().transactions.filter((t) => fundIds.includes(t.fundId) && monthOfDay(t.occurredOn) === row.month);
  return {
    ...row,
    current: row.month >= CURRENT_MONTH,
    incomePoisha: sumPoisha(inMonth.filter((t) => t.direction === "income")),
    expensePoisha: sumPoisha(inMonth.filter((t) => t.direction === "expense")),
  };
}

function validateTransaction(fundId: string, input: TransactionInput, keepHeadId: string | null = null): HeadRow | null {
  if (!Number.isSafeInteger(input.amountPoisha) || input.amountPoisha <= 0) invalid("Enter an amount above zero.", { amountPoisha: "positive" });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.occurredOn)) invalid("Pick the date of the transaction.", { occurredOn: "required" });
  const planned = input.direction === "expense" && input.status === "planned";
  if (input.occurredOn > latestAllowedDay() && !planned) invalid("The date cannot be in the future. Mark the expense as planned to date it ahead.", { occurredOn: "future" });
  if (!input.description.trim()) invalid("Write what the money was for.", { description: "required" });
  if (input.payeeUserId && !people.some((p) => p.id === input.payeeUserId)) invalid("Pick the payee from people in Big Brain, or type a name.", { payeeUserId: "not_found" });
  if (input.direction === "income") return null;
  const head = db().heads.find((h) => h.id === input.budgetHeadId && h.fundId === fundId && (!h.removed || h.id === keepHeadId));
  if (!head) invalid("Pick a category for the expense.", { budgetHeadId: "required" });
  return head;
}

function applyInput(t: FinanceTransaction, input: TransactionInput, head: HeadRow | null): void {
  t.direction = input.direction;
  t.occurredOn = input.occurredOn;
  t.budgetHeadId = head?.id ?? null;
  t.budgetHeadName = head?.name ?? null;
  t.description = input.description.trim();
  t.counterparty = input.counterparty?.trim() || null;
  t.amountPoisha = input.amountPoisha;
  t.project = projectRef(input.projectId);
  // Left out means "keep the receipt it has"; null removes it.
  if (input.receipt !== undefined) t.receipt = mockReceipt(input.receipt);
}

function transactionRow(id: string): FinanceTransaction {
  return db().transactions.find((t) => t.id === id) ?? notFound("That transaction");
}

function overviewFor(query: FinanceOverviewQuery = {}): FinanceOverview {
  const { entity = "all", tag = "all", status = "all" } = query;
  const s = db();
  const built = s.funds
    .filter((f) => matchesEntity(f.entityId, entity))
    .map((row) => ({ fund: toFund(row), summary: sheetSummary(s, row) }))
    .filter((b) => matchesPortfolioFilter({ tags: b.fund.tags, status: b.fund.effectiveStatus }, tag, status));
  const funds = built.map((b) => b.fund);
  const fundIds = funds.map((f) => f.id);
  const months = s.months.map((m) => toMonth(m, fundIds));
  const received = funds.reduce((n, f) => n + f.receivedPoisha, 0);
  const spent = funds.reduce((n, f) => n + f.spentPoisha, 0);
  const pending = s.requests.filter((r) => !r.withdrawnAt && r.status === "pending" && matchesEntity(r.entityId, entity));
  const byHead = new Map<string, { name: string; spentPoisha: number; allocatedPoisha: number }>();
  for (const head of funds.flatMap((f) => f.heads)) {
    const entry = byHead.get(head.name) ?? { name: head.name, spentPoisha: 0, allocatedPoisha: 0 };
    entry.spentPoisha += head.spentPoisha;
    entry.allocatedPoisha += head.allocatedPoisha ?? 0;
    byHead.set(head.name, entry);
  }
  const portfolioFunds = built.map(({ fund, summary }) => ({ id: fund.id, name: fund.name, code: fund.code, tags: fund.tags, status: fund.effectiveStatus, ...summary }));
  const pendingRows = s.transactions.filter((t) => fundIds.includes(t.fundId) && t.direction === "expense" && t.status === "pending" && !t.voidedAt);
  const monthSpend = (month: MonthKey) => months.find((m) => m.month === month)?.expensePoisha ?? 0;
  const pendingRequestsPoisha = pending.reduce((n, r) => n + r.amountPoisha, 0);
  return {
    entity,
    tag,
    status,
    receivedPoisha: received,
    spentPoisha: spent,
    balancePoisha: received - spent,
    spentThisMonthPoisha: monthSpend(CURRENT_MONTH),
    spentLastMonthPoisha: monthSpend(shiftMonth(CURRENT_MONTH, -1)),
    pendingRequests: pending.length,
    pendingRequestsPoisha,
    funds,
    months,
    byHead: [...byHead.values()],
    closedThrough: closedThroughOf(months),
    keyFigures: portfolioKeyFigures(portfolioFunds, {
      expenses: pendingRows.length,
      expensesPoisha: pendingRows.reduce((n, t) => n + t.amountPoisha, 0),
      requests: pending.length,
      requestsPoisha: pendingRequestsPoisha,
    }),
    portfolio: { rows: built.map(({ fund, summary }) => portfolioRow(fund, summary)), total: portfolioTotals(portfolioFunds) },
    categories: categoryBreakdown(portfolioFunds),
  };
}

function emptyOverview(query: FinanceOverviewQuery = {}): FinanceOverview {
  const { entity = "all", tag = "all", status = "all" } = query;
  // No funds, but months keep their real status so close and reopen still make sense.
  const months = db().months.map((m) => toMonth(m, []));
  return {
    entity,
    tag,
    status,
    receivedPoisha: 0,
    spentPoisha: 0,
    balancePoisha: 0,
    spentThisMonthPoisha: 0,
    spentLastMonthPoisha: 0,
    pendingRequests: 0,
    pendingRequestsPoisha: 0,
    funds: [],
    months,
    byHead: [],
    closedThrough: closedThroughOf(months),
    keyFigures: portfolioKeyFigures([], { expenses: 0, expensesPoisha: 0, requests: 0, requestsPoisha: 0 }),
    portfolio: { rows: [], total: portfolioTotals([]) },
    categories: categoryBreakdown([]),
  };
}

function publicRequest(row: RequestRow): ExpenseRequest {
  const { withdrawnAt: _withdrawnAt, ...rest } = row;
  return rest;
}

const STATUS_RANK: Record<ExpenseRequestStatus, number> = { pending: 0, approved: 1, rejected: 2, paid: 3 };

function requestRow(id: string): RequestRow {
  const row = db().requests.find((r) => r.id === id && !r.withdrawnAt);
  if (!row) notFound("That expense request");
  return row;
}

function decidableRow(id: string, action: RequestAction): RequestRow {
  requireLevel("superadmin", "Only Superadmins can decide on expense requests.");
  const row = requestRow(id);
  if (!nextRequestStatus(row.status, action)) conflict(`${row.reference} is already ${STATUS_WORD[row.status]}. Reload to see its latest status.`);
  return row;
}

function formOptionsFor(): ExpenseRequestFormOptions {
  const who = viewer();
  const active = projectSeeds.filter((p) => !("archived" in p && p.archived));
  const mine = hasLevel("admin", who) ? active : active.filter((p) => (p.memberIds as readonly string[]).includes(who.id));
  return {
    projects: mine.map((p) => ({ id: p.id, name: p.name, entityId: p.entityId as EntityId })),
    heads: ["Travel", "Equipment", "Software", "Office", "Field work"],
  };
}

const MAX_REQUEST_POISHA = lakh(5);

// Salary: invented fixed monthly amounts in taka, with the raise that applied from July 2026.
export const SALARY: Record<string, { before: number; from: number }> = {
  usr_monir: { before: 4_20_000, from: 4_50_000 },
  usr_tanvir: { before: 3_00_000, from: 3_20_000 },
  usr_farhan: { before: 1_70_000, from: 1_85_000 },
  usr_rafi: { before: 1_50_000, from: 1_60_000 },
  usr_sadia: { before: 88_000, from: 95_000 },
  usr_ayesha: { before: 1_02_000, from: 1_10_000 },
  usr_tahmina: { before: 98_000, from: 1_05_000 },
  usr_nadia: { before: 52_000, from: 55_000 },
  usr_misbah: { before: 78_000, from: 85_000 },
  usr_imran: { before: 60_000, from: 60_000 },
  usr_karim: { before: 65_000, from: 70_000 },
};
export const RAISE_FROM: MonthKey = "2026-07";
const SALARY_SINCE: MonthKey = "2025-07";

/** Gross split the usual Bangladeshi way. Integer poisha; the remainder stays in basic. */
export function salaryLines(grossPoisha: number): SalaryLine[] {
  const house = Math.floor((grossPoisha * 30) / 100);
  const medical = Math.floor((grossPoisha * 6) / 100);
  const conveyance = Math.floor((grossPoisha * 4) / 100);
  return [
    { label: "Basic", kind: "earning", amountPoisha: grossPoisha - house - medical - conveyance },
    { label: "House rent", kind: "earning", amountPoisha: house },
    { label: "Medical allowance", kind: "earning", amountPoisha: medical },
    { label: "Conveyance", kind: "earning", amountPoisha: conveyance },
  ];
}

/** The day itself, or the Sunday after when it falls on the Friday and Saturday weekend. */
function firstWorkingDayFrom(day: DayKey): DayKey {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return weekday === 5 ? addDays(day, 2) : weekday === 6 ? addDays(day, 1) : day;
}

export function salaryMonthsFor(personId: string): SalaryMonth[] {
  const plan = SALARY[personId];
  const person = people.find((p) => p.id === personId);
  if (!plan || !person || person.status !== "active") return [];
  const joined = monthOfDay(dhakaDayKey(person.joinedAt));
  let month = joined > SALARY_SINCE ? joined : SALARY_SINCE;
  const out: SalaryMonth[] = [];
  while (month <= CURRENT_MONTH) {
    const gross = taka(month >= RAISE_FROM ? plan.from : plan.before);
    const paid = month < CURRENT_MONTH;
    out.push({
      id: `sal_${personId.slice(4)}_${month.replace("-", "")}`,
      month,
      grossPoisha: gross,
      deductionsPoisha: 0,
      netPoisha: gross,
      status: paid ? "paid" : "pending",
      paidOn: paid ? firstWorkingDayFrom(dayIn(shiftMonth(month, 1), 2)) : null,
    });
    month = shiftMonth(month, 1);
  }
  return out.reverse();
}

export function mockFinanceApi(): FinanceApi {
  return {
    overview: (query = {}) => {
      return mockList(
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          return overviewFor(query);
        },
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          return emptyOverview(query);
        },
      );
    },
    funds: (query = {}) =>
      mockList(
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          return db().funds.filter((f) => matchesEntity(f.entityId, query.entity)).map(toFund);
        },
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          return [];
        },
      ),
    fund: (id) =>
      mockList(
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          const row = fundRow(id);
          const fund = toFund(row);
          const transactions = db()
            .transactions.filter((t) => t.fundId === id)
            .sort((a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt));
          return { fund, summary: sheetSummary(db(), row), transactions, closedMonths: closedMonths() };
        },
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          const row = fundRow(id);
          const fund = toFund(row);
          const summary = sheetSummary({ ...db(), transactions: [] }, row);
          return { fund: { ...fund, receivedPoisha: 0, spentPoisha: 0, balancePoisha: 0, heads: fund.heads.map((h) => ({ ...h, spentPoisha: 0, remainingPoisha: h.allocatedPoisha })) }, summary, transactions: [], closedMonths: closedMonths() };
        },
      ),
    createFund: (input) =>
      mockWrite(() => {
        requireLevel("superadmin", "Only Superadmins can create or change funds.");
        return toFund(createFundIn(db(), input));
      }),
    updateFund: (id, input) =>
      mockWrite(() => {
        requireLevel("superadmin", "Only Superadmins can create or change funds.");
        return toFund(updateFundIn(db(), id, input));
      }),
    addCategory: (fundId, input) =>
      mockWrite(() => {
        requireLevel("superadmin", "Only Superadmins can create or change funds.");
        const row = fundRow(fundId);
        addCategoryIn(db(), fundId, input);
        return toFund(row);
      }),
    updateCategory: (fundId, categoryId, input) =>
      mockWrite(() => {
        requireLevel("superadmin", "Only Superadmins can create or change funds.");
        const row = fundRow(fundId);
        updateCategoryIn(db(), fundId, categoryId, input);
        return toFund(row);
      }),
    removeCategory: (fundId, categoryId) =>
      mockWrite(() => {
        requireLevel("superadmin", "Only Superadmins can create or change funds.");
        const row = fundRow(fundId);
        removeCategoryIn(db(), fundId, categoryId);
        return toFund(row);
      }),
    addTransaction: (fundId, input) =>
      mockWrite(() => {
        requireLevel("superadmin", SUPERADMIN_ONLY);
        const fund = fundRow(fundId);
        const head = validateTransaction(fundId, input);
        refuseIfClosed(input.occurredOn);
        const t: FinanceTransaction = {
          id: newId("txn"),
          fundId,
          direction: input.direction,
          occurredOn: input.occurredOn,
          budgetHeadId: null,
          budgetHeadName: null,
          description: "",
          counterparty: null,
          amountPoisha: 0,
          project: null,
          receipt: null,
          createdBy: personRef(viewer().id),
          createdAt: nowIso(),
          expenseRequestId: null,
          voidedAt: null,
          voidedBy: null,
          voidReason: null,
          ...SEED_REGISTER,
        };
        applyInput(t, input, head);
        Object.assign(t, registerFields(db(), fund, input, Boolean(t.receipt)));
        db().transactions.push(t);
        return t;
      }),
    updateTransaction: (id, input) =>
      mockWrite(() => {
        requireLevel("superadmin", SUPERADMIN_ONLY);
        const t = transactionRow(id);
        if (t.voidedAt) conflict("This transaction is voided and can no longer change.");
        refuseIfClosed(t.occurredOn);
        const head = validateTransaction(t.fundId, input, t.budgetHeadId);
        refuseIfClosed(input.occurredOn);
        applyInput(t, input, head);
        Object.assign(t, registerFields(db(), fundRow(t.fundId), input, Boolean(t.receipt), t));
        return t;
      }),
    voidTransaction: (id, reason) =>
      mockWrite(() => {
        requireLevel("superadmin", SUPERADMIN_ONLY);
        const t = transactionRow(id);
        if (t.voidedAt) conflict("This transaction is already voided.");
        if (!reason.trim()) invalid("Write why it is voided, for the history.", { reason: "required" });
        refuseIfClosed(t.occurredOn);
        t.voidedAt = nowIso();
        t.voidedBy = personRef(viewer().id);
        t.voidReason = reason.trim();
        t.status = "void";
        return t;
      }),
    months: () =>
      mockList(
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          const ids = db().funds.map((f) => f.id);
          return db().months.map((m) => toMonth(m, ids));
        },
        () => {
          requireLevel("superadmin", SUPERADMIN_ONLY);
          return emptyOverview().months;
        },
      ),
    closeMonth: (month) =>
      mockWrite(() => {
        requireLevel("superadmin", "Only Superadmins can close a month.");
        const s = db();
        const row = s.months.find((m) => m.month === month) ?? notFound("That month");
        if (row.status === "closed") conflict(`${monthName(month)} is already closed.`);
        if (month >= CURRENT_MONTH) conflict(`${monthName(month)} has not ended yet. Close it after its last day.`);
        const earlier = s.months.filter((m) => m.month < month && m.status === "open").sort((a, b) => a.month.localeCompare(b.month))[0];
        if (earlier) conflict(`Close ${monthName(earlier.month)} first. Months close in order.`);
        row.status = "closed";
        row.closedAt = nowIso();
        row.closedBy = personRef(viewer().id);
        return toMonth(row, s.funds.map((f) => f.id));
      }),
    reopenMonth: (month, reason) =>
      mockWrite(() => {
        requireLevel("superadmin", "Only Superadmins can reopen a month.");
        const s = db();
        const row = s.months.find((m) => m.month === month) ?? notFound("That month");
        if (row.status !== "closed") conflict(`${monthName(month)} is already open.`);
        if (!reason.trim()) invalid("Write why the month is reopened. It is kept in the audit log.", { reason: "required" });
        row.status = "open";
        row.reopenedAt = nowIso();
        row.reopenedBy = personRef(viewer().id);
        row.reopenReason = reason.trim();
        return toMonth(row, s.funds.map((f) => f.id));
      }),
    exportFund: (id) =>
      mockRead(() => {
        requireLevel("superadmin", SUPERADMIN_ONLY);
        const row = fundRow(id);
        const fund = toFund(row);
        const transactions = db().transactions.filter((t) => t.fundId === id);
        const slug = fund.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        return { fileName: `${slug}-${MOCK_TODAY}.csv`, csv: fundCsv({ fund, summary: sheetSummary(db(), row), transactions, closedMonths: closedMonths() }) };
      }),
    recordExport: (input) =>
      mockWrite(() => {
        requireLevel("superadmin", SUPERADMIN_ONLY);
        if (input.kind === "fund") fundRow(input.fundId ?? "");
      }),

    myRequests: () =>
      mockList(
        () => {
          const who = viewer();
          return db()
            .requests.filter((r) => r.requester.id === who.id && !r.withdrawnAt)
            .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
            .map(publicRequest);
        },
        () => [],
      ),
    allRequests: (query = {}) =>
      mockList(
        () => {
          requireLevel("superadmin", "Only Superadmins can see everyone's expense requests.");
          return db()
            .requests.filter(
              (r) =>
                !r.withdrawnAt &&
                (!query.status || r.status === query.status) &&
                matchesEntity(r.entityId, query.entity) &&
                (!query.projectId || r.project?.id === query.projectId),
            )
            .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || b.submittedAt.localeCompare(a.submittedAt))
            .map(publicRequest);
        },
        () => {
          requireLevel("superadmin", "Only Superadmins can see everyone's expense requests.");
          return [];
        },
      ),
    getRequest: (id) =>
      mockRead(() => {
        const row = requestRow(id);
        if (row.requester.id !== viewer().id && !hasLevel("superadmin")) notFound("That expense request");
        return publicRequest(row);
      }),
    requestFormOptions: () => mockRead(formOptionsFor),
    submitRequest: (input) =>
      mockWrite(() => {
        const who = viewer();
        const purpose = input.purpose.trim();
        if (purpose.length < 3) invalid("Say what the money was for, in a few words.", { purpose: "required" });
        if (!Number.isSafeInteger(input.amountPoisha) || input.amountPoisha <= 0) invalid("Enter an amount above zero.", { amountPoisha: "positive" });
        if (input.amountPoisha > MAX_REQUEST_POISHA) invalid("Requests above ৳5,00,000 go through a fund expense, not a request.", { amountPoisha: "max" });
        if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expenseDate)) invalid("Pick the day you spent the money.", { expenseDate: "required" });
        if (input.expenseDate > latestAllowedDay()) invalid("The date cannot be in the future.", { expenseDate: "future" });
        if (!input.receipt?.name) invalid("Attach the receipt.", { receipt: "required" });
        const options = formOptionsFor();
        const project = input.projectId ? options.projects.find((p) => p.id === input.projectId) : undefined;
        if (input.projectId && !project) invalid("Pick one of your projects.", { projectId: "not_member" });
        const s = db();
        const num = s.nextReference++;
        const row: RequestRow = {
          id: `exp_${num}`,
          reference: `EXP-${String(num).padStart(4, "0")}`,
          purpose,
          amountPoisha: input.amountPoisha,
          expenseDate: input.expenseDate,
          submittedAt: nowIso(),
          requester: personRef(who.id),
          entityId: project?.entityId ?? who.entityIds[0] ?? "solutions",
          project: project ? { id: project.id, name: project.name } : null,
          suggestedHead: input.suggestedHead ?? null,
          receipt: mockReceipt(input.receipt) ?? input.receipt,
          status: "pending",
          decidedBy: null,
          decidedAt: null,
          rejectionReason: null,
          paidAt: null,
          paidFrom: null,
          transactionId: null,
          withdrawnAt: null,
        };
        s.requests.push(row);
        return publicRequest(row);
      }),
    approveRequest: (id) =>
      mockWrite(() => {
        const row = decidableRow(id, "approve");
        if (row.requester.id === viewer().id) throw new ApiError("forbidden", "You cannot approve your own request. Another Superadmin must.", 403);
        row.status = "approved";
        row.decidedBy = personRef(viewer().id);
        row.decidedAt = nowIso();
        return publicRequest(row);
      }),
    rejectRequest: (id, reason) =>
      mockWrite(() => {
        const row = decidableRow(id, "reject");
        if (!reason.trim()) invalid("Write a reason so the requester knows what to fix.", { reason: "required" });
        row.status = "rejected";
        row.decidedBy = personRef(viewer().id);
        row.decidedAt = nowIso();
        row.rejectionReason = reason.trim();
        return publicRequest(row);
      }),
    markPaid: (id, input) =>
      mockWrite(() => {
        const row = decidableRow(id, "markPaid");
        const s = db();
        const fund = s.funds.find((f) => f.id === input.fundId);
        if (!fund) invalid("Pick the fund it was paid from.", { fundId: "required" });
        const head = s.heads.find((h) => h.id === input.budgetHeadId && h.fundId === fund.id && !h.removed);
        if (!head) invalid("Pick a budget head in that fund.", { budgetHeadId: "required" });
        refuseIfClosed(MOCK_TODAY);
        const txn: FinanceTransaction = {
          ...registerFields(s, fund, { direction: "expense", occurredOn: MOCK_TODAY, description: row.purpose, amountPoisha: row.amountPoisha, counterparty: row.requester.name }, true),
          id: newId("txn"),
          fundId: fund.id,
          direction: "expense",
          occurredOn: MOCK_TODAY,
          budgetHeadId: head.id,
          budgetHeadName: head.name,
          description: `${row.reference} ${row.purpose}`,
          counterparty: row.requester.name,
          amountPoisha: row.amountPoisha,
          project: row.project,
          receipt: row.receipt,
          createdBy: personRef(viewer().id),
          createdAt: nowIso(),
          expenseRequestId: row.id,
          voidedAt: null,
          voidedBy: null,
          voidReason: null,
        };
        s.transactions.push(txn);
        row.status = "paid";
        row.paidAt = txn.createdAt;
        row.paidFrom = { fundId: fund.id, fundName: fund.name, budgetHeadId: head.id, budgetHeadName: head.name };
        row.transactionId = txn.id;
        return publicRequest(row);
      }),
    withdrawRequest: (id) =>
      mockWrite(() => {
        const row = requestRow(id);
        if (row.requester.id !== viewer().id) notFound("That expense request");
        if (!nextRequestStatus(row.status, "withdraw")) conflict(`${row.reference} is already ${STATUS_WORD[row.status]} and can no longer be withdrawn.`);
        row.withdrawnAt = nowIso();
      }),
    restoreRequest: (id) =>
      mockWrite(() => {
        const row = db().requests.find((r) => r.id === id);
        if (!row || row.requester.id !== viewer().id) notFound("That expense request");
        row.withdrawnAt = null;
        return publicRequest(row);
      }),

    mySalary: () => mockList(() => salaryMonthsFor(viewer().id), () => []),
    payslip: (id) =>
      mockRead(() => {
        const who = viewer();
        const month = salaryMonthsFor(who.id).find((m) => m.id === id);
        if (!month) notFound("That payslip");
        const entityId = who.entityIds[0] ?? "solutions";
        const serial = 400 + Number(month.month.slice(5)) * 3 + who.id.length;
        return {
          ...month,
          person: personRef(who.id),
          title: who.title ?? who.role.name,
          entityId,
          lines: salaryLines(month.grossPoisha),
          paymentNote: month.status === "paid" ? `Bank transfer to the account ending ${String(1000 + who.id.length * 371).slice(-4)}` : null,
          documentReference: month.status === "paid" ? `${entityId === "lab" ? "LAB" : "SOL"}-${month.month.slice(0, 4)}-PS-${String(serial).padStart(4, "0")}` : null,
          documentId: null,
          method: month.status === "paid" ? "bank_transfer" : null,
        };
      }),
  };
}

// ---------- HTTP ----------

const enc = encodeURIComponent;

/** Uploads the receipt's bytes first (signed URL), then returns the input with the stored fileId and no Blob. */
async function withUpload<T extends { receipt?: FinanceFile | null }>(http: Http, input: T, ownerModule: "expense" | "fund"): Promise<T> {
  const receipt = input.receipt;
  if (!receipt?.file) return input;
  const { file, ...meta } = receipt;
  const fileId = await uploadFile(http, file, { name: receipt.name, ownerModule });
  return { ...input, receipt: { ...meta, fileId } };
}

export function httpFinanceApi(http: Http): FinanceApi {
  return {
    overview: (query = {}) => http.get(`/v1/finance/overview${qs({ entity: query.entity, tag: query.tag, status: query.status })}`),
    funds: (query = {}) => http.get(`/v1/funds${qs({ entity: query.entity })}`),
    fund: (id) => http.get(`/v1/funds/${enc(id)}`),
    createFund: (input) => http.post("/v1/funds", input),
    updateFund: (id, input) => http.patch(`/v1/funds/${enc(id)}`, input),
    addCategory: (fundId, input) => http.post(`/v1/funds/${enc(fundId)}/categories`, input),
    updateCategory: (fundId, categoryId, input) => http.patch(`/v1/funds/${enc(fundId)}/categories/${enc(categoryId)}`, input),
    removeCategory: (fundId, categoryId) => http.delete(`/v1/funds/${enc(fundId)}/categories/${enc(categoryId)}`),
    addTransaction: async (fundId, input) => http.post(`/v1/funds/${enc(fundId)}/transactions`, await withUpload(http, input, "fund")),
    updateTransaction: async (id, input) => http.patch(`/v1/transactions/${enc(id)}`, await withUpload(http, input, "fund")),
    voidTransaction: (id, reason) => http.post(`/v1/transactions/${enc(id)}/void`, { reason }),
    months: () => http.get("/v1/finance/months"),
    closeMonth: (month) => http.post(`/v1/finance/months/${enc(month)}/close`),
    reopenMonth: (month, reason) => http.post(`/v1/finance/months/${enc(month)}/reopen`, { reason }),
    exportFund: (id) => http.get(`/v1/funds/${enc(id)}/export${qs({ format: "csv" })}`),
    recordExport: (input) => http.post("/v1/finance/exports", input),
    myRequests: () => http.get("/v1/me/expense-requests"),
    allRequests: (query = {}) => http.get(`/v1/expense-requests${qs({ status: query.status, entity: query.entity, project: query.projectId })}`),
    getRequest: (id) => http.get(`/v1/expense-requests/${enc(id)}`),
    requestFormOptions: () => http.get("/v1/me/expense-requests/options"),
    submitRequest: async (input) => http.post("/v1/me/expense-requests", await withUpload(http, input, "expense")),
    approveRequest: (id) => http.post(`/v1/expense-requests/${enc(id)}/approve`),
    rejectRequest: (id, reason) => http.post(`/v1/expense-requests/${enc(id)}/reject`, { reason }),
    markPaid: (id, input) => http.post(`/v1/expense-requests/${enc(id)}/mark-paid`, input),
    withdrawRequest: (id) => http.delete(`/v1/me/expense-requests/${enc(id)}`),
    restoreRequest: (id) => http.post(`/v1/me/expense-requests/${enc(id)}/restore`),
    mySalary: () => http.get("/v1/me/salary"),
    payslip: (id) => http.get(`/v1/me/salary/${enc(id)}`),
  };
}
