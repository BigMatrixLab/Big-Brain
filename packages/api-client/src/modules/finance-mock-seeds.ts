import type { BudgetHeadName, DayKey, EntityId, ExpenseRequest, FinanceFile, FinanceTransaction, FundStatus, FundType, MonthKey, PersonRef } from "@big-brain/types";
import { dhakaDayKey } from "@big-brain/shared";
import { rememberBlob } from "../mock/blobs";
import { FIXTURE_NOW, projectSeeds } from "../mock/fixtures";
import { monthOfDay, shiftMonth } from "./finance-rules";

// ---------- Mock data ----------

/** "Today" for the mock's rules, in Dhaka: Wed 18 Nov 2026. */
export const MOCK_TODAY: DayKey = dhakaDayKey(FIXTURE_NOW);

/** The latest day a date may be: the fixture day, or the real Dhaka day once the clock passes it (forms default to the real today). */
export function latestAllowedDay(): DayKey {
  const real = dhakaDayKey(Date.now());
  return real > MOCK_TODAY ? real : MOCK_TODAY;
}
export const CURRENT_MONTH: MonthKey = monthOfDay(MOCK_TODAY);
/** The six months the overview covers, oldest first: Jun to Nov 2026. */
export const WINDOW: MonthKey[] = Array.from({ length: 6 }, (_, i) => shiftMonth(CURRENT_MONTH, i - 5));

export const lakh = (n: number) => Math.round(n * 1_00_000 * 100);
export const taka = (n: number) => Math.round(n * 100);

export interface FundSeed {
  id: string;
  name: string;
  type: FundType;
  source: string;
  entityId: EntityId;
  total: number;
  startsOn: DayKey;
  endsOn: DayKey;
  heads: [BudgetHeadName, number][];
  code?: string;
  projectId?: string;
  piUserId?: string;
  assistantIds?: string[];
  /** Monthly salary in taka per RA, by person id. */
  assistantSalaries?: Record<string, number>;
  awardId?: string;
}

/** A fund as the mock stores it: the seed's details, with people kept as ids. */
export interface FundRowMock {
  id: string;
  name: string;
  type: FundType;
  source: string;
  entityId: EntityId;
  totalPoisha: number;
  startsOn: DayKey;
  endsOn: DayKey;
  status: FundStatus;
  code: string | null;
  projectId: string | null;
  piUserId: string | null;
  piName: string | null;
  assistantIds: string[];
  /** Monthly salary in poisha per RA, by person id. RAs without one are left out. */
  assistantSalaries: Record<string, number>;
  awardId: string | null;
}

export const FUND_SEEDS: FundSeed[] = [
  {
    id: "fund_sol_operating",
    name: "Company operating fund",
    type: "internal",
    source: "Client receipts and retained earnings",
    entityId: "solutions",
    total: lakh(60),
    startsOn: "2026-01-01",
    endsOn: "2026-12-31",
    heads: [["Salary", lakh(36)], ["Software", lakh(4)], ["Office", lakh(7.5)], ["Travel", lakh(2.5)], ["Equipment", lakh(6)]],
    code: "SOL",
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
    code: "DLT",
    projectId: "prj_ledger",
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
    code: "LAB",
    projectId: "prj_monsoon",
    piUserId: "usr_monir",
    assistantIds: ["usr_nadia", "usr_ayesha"],
    // Each RA is paid differently: a research assistant and a researcher.
    assistantSalaries: { usr_nadia: 35_000, usr_ayesha: 48_500 },
    awardId: "ICT-INNOV-2026-014",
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
    code: "SEED",
    projectId: "prj_bangla_nlp",
    piUserId: "usr_tahmina",
  },
];

/** Monthly spend per head in taka, Jun to Nov, and the line each month uses. */
export const SPEND: Record<string, Partial<Record<BudgetHeadName, { amounts: number[]; lines: [string, string | null][] }>>> = {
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
export const INCOME: Record<string, [number, number, number, string, string][]> = {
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

export const PROJECT_FOR_FUND: Record<string, string | null> = {
  fund_sol_operating: null,
  fund_sol_delta: null,
  fund_lab_grant: "prj_monsoon",
  fund_lab_seed: "prj_bangla_nlp",
};

export function projectRef(id: string | null | undefined): { id: string; name: string } | null {
  if (!id) return null;
  const p = projectSeeds.find((x) => x.id === id);
  return p ? { id: p.id, name: p.name } : null;
}

export function dayIn(month: MonthKey, day: number): DayKey {
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** UTC timestamp for a Dhaka day at a given hour. */
export function stamp(day: DayKey, hour = 11): string {
  return new Date(Date.parse(`${day}T${String(hour).padStart(2, "0")}:00:00+06:00`)).toISOString();
}

/** Keeps a picked file's bytes in memory (mock mode) and drops the Blob from the stored record. */
export function mockReceipt(receipt: FinanceFile | null | undefined): FinanceFile | null {
  if (!receipt) return null;
  const { file, ...stored } = receipt;
  return file ? { ...stored, fileId: rememberBlob(file) } : stored;
}

export function receiptFor(description: string, i: number): FinanceFile {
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

export interface HeadRow {
  id: string;
  fundId: string;
  name: BudgetHeadName;
  allocatedPoisha: number;
}

export interface FinanceStore {
  funds: FundRowMock[];
  heads: HeadRow[];
  transactions: FinanceTransaction[];
  months: MonthRow[];
  requests: RequestRow[];
  nextReference: number;
}
