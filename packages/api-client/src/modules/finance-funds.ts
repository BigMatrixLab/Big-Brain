import type {
  DayKey,
  EntityId,
  FinanceTransaction,
  Fund,
  FundCategoryInput,
  FundCreateInput,
  FundInput,
  FundSheetSummary,
  FundStatus,
  FundTag,
  FundType,
  TransactionInput,
} from "@big-brain/types";
import {
  effectiveFundStatus,
  expenseNumber,
  FIRST_RECEIPT_NUMBER,
  FUND_CODE_PATTERN,
  LAB_GRANT_CATEGORIES,
  nextNumber,
  receiptReference,
  summariseSheet,
} from "@big-brain/shared";
import { people, personRef, projectSeeds } from "../mock/fixtures";
import { conflict, invalid, newId, notFound } from "../mock/transport";

/*
 * Finance v2 funds for the api-client mock (docs/01-product/finance-v2-plan.md): fund headers,
 * the HealthTech grant from the owner's sheet, register numbers, the sheet summary and the
 * create and edit rules. The API keeps the same rules in apps/api/src/modules/finance.
 */

export interface HeadRow {
  id: string;
  fundId: string;
  name: string;
  allocatedPoisha: number | null;
  position: number;
  removed: boolean;
}

export interface FundStoreRow {
  id: string;
  name: string;
  type: FundType;
  source: string;
  entityId: EntityId;
  totalPoisha: number;
  startsOn: DayKey;
  endsOn: DayKey;
  code: string | null;
  tags: FundTag[];
  status: FundStatus;
  piUserId: string | null;
  piName: string | null;
  raIds: string[];
  awardId: string | null;
  projectId: string | null;
}

export interface FundStoreLike {
  funds: FundStoreRow[];
  heads: HeadRow[];
  transactions: FinanceTransaction[];
}

export type FundHeader = Pick<FundStoreRow, "code" | "tags" | "status" | "piUserId" | "piName" | "raIds" | "awardId" | "projectId">;

/** Header fields for the four original demo funds. */
export const FUND_HEADERS: Record<string, FundHeader> = {
  fund_sol_operating: { code: "SOLOPS", tags: ["company_fund"], status: "active", piUserId: null, piName: null, raIds: [], awardId: null, projectId: null },
  fund_sol_delta: { code: "DELTA", tags: ["company_fund"], status: "active", piUserId: null, piName: null, raIds: [], awardId: null, projectId: null },
  fund_lab_grant: { code: "LRG", tags: ["lab_grant"], status: "active", piUserId: "usr_ayesha", piName: null, raIds: ["usr_nadia"], awardId: "ICT-INN-2026-014", projectId: "prj_monsoon" },
  fund_lab_seed: { code: "SEED", tags: ["company_fund"], status: "active", piUserId: null, piName: null, raIds: [], awardId: null, projectId: "prj_bangla_nlp" },
};

/** Months before the overview window that hold the HealthTech register; the demo has them closed. */
export const EARLIER_CLOSED_MONTHS = ["2026-02", "2026-03", "2026-04", "2026-05"];

const HT = "fund_lab_healthtech";
const taka = (n: number) => Math.round(n * 100);

function stampAt(day: DayKey, hour: number): string {
  return new Date(Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00+06:00`)).toISOString();
}

type HtRow = [day: DayKey, category: string, description: string, payee: string, amountTaka: number, status: "approved" | "pending"];

// The owner's "Grant - Dummy" tab. RA salary payees are the fund's RAs (Nadia Karim, Ayesha Rahman).
const HT_ROWS: HtRow[] = [
  ["2026-02-15", "RA salary", "February RA research stipend", "usr_nadia", 3_800, "approved"],
  ["2026-02-22", "Equipment", "Biometric wearable sensor kits", "Polar Electro Inc", 5_400, "approved"],
  ["2026-03-05", "Data collection", "Clinical participant survey incentives", "ClinTrial Rewards LLC", 3_200, "approved"],
  ["2026-03-15", "RA salary", "March RA research stipend", "usr_ayesha", 3_800, "approved"],
  ["2026-03-25", "Transportation", "Field visit to regional hospital sites", "Amtrak", 640, "approved"],
  ["2026-04-02", "Equipment", "HIPAA-compliant server hardware", "Dell Technologies", 9_200, "approved"],
  ["2026-04-15", "RA salary", "April RA research stipend", "usr_nadia", 3_800, "approved"],
  ["2026-04-28", "Data collection", "Telehealth API integration service fee", "Twilio Healthcare", 1_450, "approved"],
  ["2026-05-10", "Others", "Institutional review board (IRB) filing", "University IRB Office", 750, "approved"],
  ["2026-05-15", "RA salary", "May RA research stipend", "usr_ayesha", 3_800, "approved"],
  ["2026-05-18", "Transportation", "Digital health summit travel", "United Airlines", 1_150, "pending"],
  ["2026-05-22", "Others", "Patient consent forms translation", "Apex Translations", 520, "pending"],
];

/** The HealthTech grant from the owner's sheet: fund, five categories, the award advice and twelve expenses. */
export function healthTechSeed(): { fund: FundStoreRow; heads: HeadRow[]; transactions: FinanceTransaction[] } {
  const fund: FundStoreRow = {
    id: HT,
    name: "HealthTech - Remote Patient Monitoring",
    type: "grant",
    source: "National Institutes of Health research grant",
    entityId: "lab",
    totalPoisha: taka(2_25_000),
    startsOn: "2026-02-01",
    endsOn: "2027-01-31",
    code: "HT",
    tags: ["lab_grant"],
    status: "active",
    piUserId: "usr_tahmina",
    piName: null,
    raIds: ["usr_nadia", "usr_ayesha"],
    awardId: "NIH-R01-HT-2026",
    projectId: null,
  };
  const heads: HeadRow[] = LAB_GRANT_CATEGORIES.map((name, position) => ({ id: `head_healthtech_${name.toLowerCase().replace(/\s+/g, "_")}`, fundId: HT, name, allocatedPoisha: null, position, removed: false }));
  const tanvir = personRef("usr_tanvir");
  const base = { fundId: HT, project: null, createdBy: tanvir, expenseRequestId: null, voidedAt: null, voidedBy: null, voidReason: null };
  const transactions: FinanceTransaction[] = [
    {
      ...base,
      id: "txn_ht_award",
      direction: "income",
      occurredOn: "2026-02-01",
      budgetHeadId: null,
      budgetHeadName: null,
      description: "Grant award disbursement",
      counterparty: "National Institutes of Health",
      amountPoisha: taka(2_25_000),
      receipt: { name: "nih-award-advice.pdf", sizeBytes: 210_000, contentType: "application/pdf" },
      createdAt: stampAt("2026-02-01", 15),
      expenseNo: null,
      payee: null,
      receiptRef: null,
      status: "approved",
    },
    ...HT_ROWS.map(([day, category, description, payee, amount, status], i): FinanceTransaction => {
      const head = heads.find((h) => h.name === category);
      const n = i + 1;
      const person = payee.startsWith("usr_") ? personRef(payee) : null;
      return {
        ...base,
        id: `txn_ht_${String(n).padStart(3, "0")}`,
        direction: "expense",
        occurredOn: day,
        budgetHeadId: head?.id ?? null,
        budgetHeadName: category,
        description,
        counterparty: person ? person.name : payee,
        amountPoisha: taka(amount),
        receipt: { name: `rcp-${2000 + n}.pdf`, sizeBytes: 120_000 + n * 4_099, contentType: "application/pdf" },
        createdAt: stampAt(day, 15),
        expenseNo: expenseNumber("HT", n),
        payee: person,
        receiptRef: receiptReference(2000 + n),
        status,
      };
    }),
  ];
  return { fund, heads, transactions };
}

/** Gives expenses without a number one from their fund's code, and receipts without a reference one, oldest first. */
export function numberRegister(funds: readonly FundStoreRow[], transactions: FinanceTransaction[]): void {
  const ordered = [...transactions].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const refs = transactions.map((t) => t.receiptRef);
  for (const t of ordered) {
    const code = funds.find((f) => f.id === t.fundId)?.code;
    if (t.direction === "expense" && !t.expenseNo && code) t.expenseNo = expenseNumber(code, nextNumber(transactions.map((x) => x.fundId === t.fundId ? x.expenseNo : null), `EXP-${code}-`));
  }
  // Generated references run in date order from RCP-1001; the HealthTech sheet keeps its RCP-2001 to RCP-2012.
  let next = FIRST_RECEIPT_NUMBER;
  for (const t of ordered) {
    if (!t.receipt || t.receiptRef) continue;
    while (refs.includes(receiptReference(next))) next += 1;
    t.receiptRef = receiptReference(next);
    refs.push(t.receiptRef);
  }
}

/** True when a row counts in totals: approved and not voided. */
export function counts(t: { voidedAt: string | null; status?: string }): boolean {
  return !t.voidedAt && (t.status === undefined || t.status === "approved");
}

/** The header fields of a Fund. */
export function fundHeader(row: FundStoreRow, today: DayKey): Pick<Fund, "code" | "tags" | "status" | "effectiveStatus" | "pi" | "piName" | "ras" | "awardId" | "project"> {
  const project = row.projectId ? projectSeeds.find((p) => p.id === row.projectId) : undefined;
  return {
    code: row.code,
    tags: [...row.tags].sort(),
    status: row.status,
    effectiveStatus: effectiveFundStatus(row.status, row.startsOn, today),
    pi: row.piUserId ? personRef(row.piUserId) : null,
    piName: row.piName,
    ras: row.raIds.map(personRef),
    awardId: row.awardId,
    project: project ? { id: project.id, name: project.name } : null,
  };
}

export function sheetSummary(store: FundStoreLike, fund: FundStoreRow): FundSheetSummary {
  const sums = store.transactions
    .filter((t) => t.fundId === fund.id && t.direction === "expense" && !t.voidedAt)
    .map((t) => ({ headId: t.budgetHeadId, status: t.status, total: t.amountPoisha }));
  return summariseSheet(
    fund.totalPoisha,
    store.heads.filter((h) => h.fundId === fund.id).sort((a, b) => a.position - b.position).map((h) => ({ id: h.id, name: h.name, allocatedPoisha: h.allocatedPoisha, removed: h.removed })),
    sums,
  );
}

// ---------- Create and edit ----------

function checkFund(store: FundStoreLike, input: FundInput, fundId: string | null): FundStoreRow {
  const code = input.code.trim().toUpperCase();
  if (input.name.trim().length < 3) invalid("Write the project title, like HealthTech remote monitoring.", { name: "required" });
  if (!FUND_CODE_PATTERN.test(code)) invalid("Use 2 to 8 letters or digits, starting with a letter, like HT.", { code: "pattern" });
  if (input.tags.length === 0) invalid("Tag the fund as a Lab grant, a Company fund or both.", { tags: "required" });
  if (!Number.isSafeInteger(input.totalPoisha) || input.totalPoisha < 0) invalid("Enter the total award, zero or more.", { totalPoisha: "invalid" });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startsOn) || !/^\d{4}-\d{2}-\d{2}$/.test(input.endsOn)) invalid("Pick the start and end dates.", { startsOn: "required" });
  if (input.endsOn < input.startsOn) invalid("The end date must be on or after the start date.", { endsOn: "before_start" });
  if (!input.source.trim()) invalid("Name the funder or source.", { source: "required" });
  const active = (id: string) => people.some((p) => p.id === id && p.status === "active");
  if (input.piUserId && !active(input.piUserId)) invalid("Pick the PI from active people, or type an outside PI's name.", { piUserId: "not_found" });
  if ((input.raIds ?? []).some((id) => !active(id))) invalid("Pick RAs from active people in Big Brain.", { raIds: "not_found" });
  if (input.projectId && !projectSeeds.some((p) => p.id === input.projectId)) invalid("Pick a project from the list.", { projectId: "not_found" });
  const clash = store.funds.find((f) => f.code === code && f.id !== fundId);
  if (clash) conflict(`${clash.name} already uses the code ${code}. Pick another.`);
  return {
    id: fundId ?? newId("fund"),
    name: input.name.trim(),
    type: input.type,
    source: input.source.trim(),
    entityId: input.entityId,
    totalPoisha: input.totalPoisha,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    code,
    tags: [...new Set(input.tags)],
    status: input.status,
    piUserId: input.piUserId || null,
    piName: input.piUserId ? null : input.piName?.trim() || null,
    raIds: [...new Set(input.raIds ?? [])],
    awardId: input.awardId?.trim() || null,
    projectId: input.projectId || null,
  };
}

export function createFundIn(store: FundStoreLike, input: FundCreateInput): FundStoreRow {
  const row = checkFund(store, input, null);
  const names = input.categories?.length ? input.categories : input.tags.includes("lab_grant") ? LAB_GRANT_CATEGORIES.map((name) => ({ name, allocatedPoisha: null })) : [];
  store.funds.push(row);
  names.forEach((c, position) => store.heads.push({ id: newId("head"), fundId: row.id, name: c.name.trim(), allocatedPoisha: c.allocatedPoisha ?? null, position, removed: false }));
  return row;
}

export function updateFundIn(store: FundStoreLike, id: string, input: FundInput): FundStoreRow {
  const index = store.funds.findIndex((f) => f.id === id);
  if (index < 0) notFound("That fund");
  const row = checkFund(store, input, id);
  const oldCode = store.funds[index]?.code;
  store.funds[index] = row;
  if (oldCode !== row.code) numberRegister(store.funds, store.transactions);
  return row;
}

function activeHead(store: FundStoreLike, fundId: string, headId: string): HeadRow {
  return store.heads.find((h) => h.id === headId && h.fundId === fundId && !h.removed) ?? notFound("That category");
}

function checkCategory(store: FundStoreLike, fundId: string, input: FundCategoryInput, exceptId?: string): { name: string; allocatedPoisha: number | null } {
  const name = input.name.trim();
  if (!name) invalid("Name the category, like Equipment.", { name: "required" });
  const allocated = input.allocatedPoisha ?? null;
  if (allocated !== null && (!Number.isSafeInteger(allocated) || allocated < 0)) invalid("Enter zero or more.", { allocatedPoisha: "invalid" });
  if (store.heads.some((h) => h.fundId === fundId && !h.removed && h.id !== exceptId && h.name.toLowerCase() === name.toLowerCase())) conflict(`This fund already has a category called ${name}.`);
  return { name, allocatedPoisha: allocated };
}

export function addCategoryIn(store: FundStoreLike, fundId: string, input: FundCategoryInput): void {
  const fields = checkCategory(store, fundId, input);
  const own = store.heads.filter((h) => h.fundId === fundId);
  store.heads.push({ id: newId("head"), fundId, ...fields, position: own.reduce((n, h) => Math.max(n, h.position + 1), 0), removed: false });
}

export function updateCategoryIn(store: FundStoreLike, fundId: string, headId: string, input: FundCategoryInput): void {
  const head = activeHead(store, fundId, headId);
  Object.assign(head, checkCategory(store, fundId, input, headId));
  for (const t of store.transactions) if (t.budgetHeadId === headId) t.budgetHeadName = head.name;
}

export function removeCategoryIn(store: FundStoreLike, fundId: string, headId: string): void {
  activeHead(store, fundId, headId).removed = true;
}

/** Register fields for a new or edited row: status, number, receipt reference and payee. */
export function registerFields(
  store: FundStoreLike,
  fund: FundStoreRow,
  input: TransactionInput,
  hasReceipt: boolean,
  existing?: FinanceTransaction,
): Pick<FinanceTransaction, "status" | "expenseNo" | "receiptRef" | "payee" | "counterparty"> {
  const status = input.direction === "income" ? "approved" : (input.status ?? "approved");
  const payee = input.payeeUserId ? personRef(input.payeeUserId) : null;
  const expenseNo =
    existing?.expenseNo ??
    (input.direction === "expense" && fund.code ? expenseNumber(fund.code, nextNumber(store.transactions.filter((t) => t.fundId === fund.id).map((t) => t.expenseNo), `EXP-${fund.code}-`)) : null);
  const receiptRef =
    input.receiptRef?.trim() || existing?.receiptRef || (hasReceipt ? receiptReference(nextNumber(store.transactions.map((t) => t.receiptRef), "RCP-", FIRST_RECEIPT_NUMBER)) : null);
  return { status, expenseNo, receiptRef, payee, counterparty: input.counterparty?.trim() || payee?.name || null };
}
