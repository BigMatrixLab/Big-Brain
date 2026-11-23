import type { EntityId, PersonRef } from "./core";

// Types for the Finance module (docs/01-product/feature-plan.md, Finance).
// Money is always integer poisha (1 taka = 100 poisha). Calendar days are
// "YYYY-MM-DD" and months "YYYY-MM", both in Dhaka time.

/** "2026-10". */
export type MonthKey = string;

/** "2026-10-14". */
export type DayKey = string;

/**
 * Budget heads used across funds. A fund may hold any subset of them. New grants use the
 * finance sheet's five categories: RA salary, Equipment, Data collection, Transportation, Others.
 */
export type BudgetHeadName =
  | "Salary"
  | "Equipment"
  | "Travel"
  | "Software"
  | "Office"
  | "Field work"
  | "RA salary"
  | "Data collection"
  | "Transportation"
  | "Others";

export type FundStatus = "active" | "closed";

export type FundType = "grant" | "investment" | "client" | "internal";

/** A file already uploaded through the API (receipt, agreement). */
export interface FinanceFile {
  name: string;
  sizeBytes: number;
  /** "image/jpeg", "application/pdf". */
  contentType: string;
  /** The stored file, when its bytes were uploaded. Ask `files.url` for a download link. */
  fileId?: string;
  /** Input only: the file itself. Uploaded by the client, never sent in JSON. */
  file?: Blob;
}

export interface FinanceBudgetHead {
  id: string;
  fundId: string;
  name: BudgetHeadName;
  allocatedPoisha: number;
  /** Sum of expenses that are not voided. Computed, never stored. */
  spentPoisha: number;
  /** allocated - spent. Negative when over budget. */
  remainingPoisha: number;
}

export interface Fund {
  id: string;
  name: string;
  type: FundType;
  /** Funder or source, "ICT Division innovation grant". */
  source: string;
  entityId: EntityId;
  /** Amount agreed for the fund. */
  totalPoisha: number;
  startsOn: DayKey;
  endsOn: DayKey;
  /** Income received so far (not voided). */
  receivedPoisha: number;
  /** Expenses so far (not voided). */
  spentPoisha: number;
  /** received - spent: money on hand. */
  balancePoisha: number;
  heads: FinanceBudgetHead[];
  status: FundStatus;
  /** Short code used in expense numbers: "HT" gives EXP-HT-001. Null until one is set. */
  code: string | null;
  /** The project the fund pays for (the sheet's "Project title" when set). */
  project: { id: string; name: string } | null;
  /** Principal investigator in Big Brain, or `piName` for someone outside. */
  pi: PersonRef | null;
  piName: string | null;
  /** Assigned research assistants, in order. */
  assistants: PersonRef[];
  /** Each assigned RA's monthly salary from this fund, by person id. RAs without a salary set are left out. */
  assistantSalaries: Record<string, number>;
  /** Funder's award or grant id. */
  awardId: string | null;
}

/** Create a fund (grant) or change its details. Superadmin only. */
export interface FundInput {
  /** The project title. */
  name: string;
  type: FundType;
  source: string;
  entityId: EntityId;
  /** Total award amount. */
  totalPoisha: number;
  startsOn: DayKey;
  endsOn: DayKey;
  status?: FundStatus;
  /** 2 to 8 letters or digits, unique: "HT". Setting it numbers every expense without one. */
  code?: string | null;
  projectId?: string | null;
  piUserId?: string | null;
  /** An outside PI. Ignored when `piUserId` is set. */
  piName?: string | null;
  assistantIds?: string[];
  /** Monthly salary per assigned RA, by person id; null or left out for no salary set. Left out entirely on edit: unchanged. */
  assistantSalaries?: Record<string, number | null>;
  awardId?: string | null;
  /** Budget per head. Rows with an `id` change that head; rows without one add a head. Heads left out stay. */
  heads?: { id?: string; name: BudgetHeadName; allocatedPoisha: number }[];
}

export type TransactionDirection = "income" | "expense";

export interface FinanceTransaction {
  id: string;
  fundId: string;
  direction: TransactionDirection;
  occurredOn: DayKey;
  /** Expenses always have a head; income never does. */
  budgetHeadId: string | null;
  budgetHeadName: BudgetHeadName | null;
  description: string;
  /** Who was paid (expense) or who paid (income). */
  counterparty: string | null;
  amountPoisha: number;
  project: { id: string; name: string } | null;
  receipt: FinanceFile | null;
  createdBy: PersonRef;
  createdAt: string;
  /** Set when an approved expense request was paid from this fund. */
  expenseRequestId: string | null;
  /** Expenses: "EXP-HT-001" once the fund has a code. */
  expenseNo: string | null;
  /** Typed receipt or invoice reference, "RCP-2001". */
  receiptRef: string | null;
  /** Voided rows stay on the sheet, struck through, and count for nothing. */
  voidedAt: string | null;
  voidedBy: PersonRef | null;
  voidReason: string | null;
}

export interface TransactionInput {
  direction: TransactionDirection;
  occurredOn: DayKey;
  /** Required for expenses, ignored for income. */
  budgetHeadId?: string | null;
  description: string;
  counterparty?: string | null;
  amountPoisha: number;
  projectId?: string | null;
  receipt?: FinanceFile | null;
  receiptRef?: string | null;
}

export interface FundSheet {
  fund: Fund;
  transactions: FinanceTransaction[];
  /** Months that are closed; their rows are read-only. */
  closedMonths: MonthKey[];
}

export type MonthStatus = "open" | "closed";

export interface FinanceMonth {
  month: MonthKey;
  status: MonthStatus;
  /** The month has not ended yet (Dhaka time), so it cannot be closed. */
  current: boolean;
  incomePoisha: number;
  expensePoisha: number;
  closedAt: string | null;
  closedBy: PersonRef | null;
  /** Last reopening, kept after the month is closed again. */
  reopenedAt: string | null;
  reopenedBy: PersonRef | null;
  reopenReason: string | null;
}

export type FinanceEntityFilter = "all" | EntityId;

export interface FinanceOverview {
  entity: FinanceEntityFilter;
  receivedPoisha: number;
  spentPoisha: number;
  balancePoisha: number;
  /** Current month (Dhaka). */
  spentThisMonthPoisha: number;
  spentLastMonthPoisha: number;
  pendingRequests: number;
  pendingRequestsPoisha: number;
  funds: Fund[];
  /** The last six months, oldest first, with their status. */
  months: FinanceMonth[];
  /** Spending by budget head name across the listed funds. */
  byHead: { name: BudgetHeadName; spentPoisha: number; allocatedPoisha: number }[];
  /** Spending per project and sheet category across the listed funds, projects A to Z, "no project" last. */
  byProject: ProjectSpending[];
  /** Latest month that is closed with every earlier month closed too. */
  closedThrough: MonthKey | null;
}

/** The five categories of the finance sheet. Budget heads map onto them (Travel is Transportation, Field work is Data collection). */
export type ExpenseCategory = "data_collection" | "transportation" | "equipment" | "salary" | "other";

/** What a member may ask money for. Salary is never paid through a request. */
export type RequestCategory = Exclude<ExpenseCategory, "salary">;

/** Expenses recorded against one project, split by sheet category. Voided rows do not count. */
export interface ProjectSpending {
  /** Null for expenses not tied to a project. */
  project: { id: string; name: string } | null;
  byCategory: Record<ExpenseCategory, number>;
  totalPoisha: number;
}

export type ExpenseRequestStatus = "pending" | "approved" | "rejected" | "paid";

export interface ExpenseRequest {
  id: string;
  /** Human-facing number, "EXP-0187". */
  reference: string;
  purpose: string;
  amountPoisha: number;
  expenseDate: DayKey;
  submittedAt: string;
  requester: PersonRef;
  entityId: EntityId;
  project: { id: string; name: string } | null;
  /** What the money is for when it is not for a project ("Office internet bill"). Set only when `project` is null. */
  projectOther: string | null;
  category: RequestCategory;
  /** Head the category suggests. The Superadmin picks the real one when paying. */
  suggestedHead: BudgetHeadName | null;
  receipt: FinanceFile;
  status: ExpenseRequestStatus;
  decidedBy: PersonRef | null;
  decidedAt: string | null;
  /** Reason given when rejecting. */
  rejectionReason: string | null;
  paidAt: string | null;
  /** Where it was paid from, once paid. */
  paidFrom: { fundId: string; fundName: string; budgetHeadId: string; budgetHeadName: BudgetHeadName } | null;
  transactionId: string | null;
}

export interface ExpenseRequestInput {
  purpose: string;
  amountPoisha: number;
  expenseDate: DayKey;
  category: RequestCategory;
  /** One of the person's projects. Leave it out and fill `projectOther` when the money is not for a project. */
  projectId?: string | null;
  /** Required, and not blank, when there is no project. */
  projectOther?: string | null;
  /** Ignored when absent: the category's head is used. */
  suggestedHead?: BudgetHeadName | null;
  receipt: FinanceFile;
}

export interface ExpenseRequestQuery {
  status?: ExpenseRequestStatus;
  entity?: FinanceEntityFilter;
  projectId?: string;
}

/** What the request form may offer the signed-in person. */
export interface ExpenseRequestFormOptions {
  projects: { id: string; name: string; entityId: EntityId }[];
  categories: RequestCategory[];
  heads: BudgetHeadName[];
}

/**
 * Member expense account: money owed to a person for approved requests.
 * Kept apart from salary and never merged with it.
 * total = approved + paid; due = approved, not paid yet.
 */
export interface ExpenseAccountRow {
  person: PersonRef;
  /** Null groups every request that was not for a project ("Other"). */
  project: { id: string; name: string } | null;
  totalPoisha: number;
  paidPoisha: number;
  duePoisha: number;
  /** Approved or paid requests counted. */
  requests: number;
}

export interface ExpenseAccount {
  /** Sorted by project (A to Z, Other last), then by person. */
  rows: ExpenseAccountRow[];
  totalPoisha: number;
  paidPoisha: number;
  duePoisha: number;
}

export interface ExpenseAccountQuery {
  entity?: FinanceEntityFilter;
  projectId?: string;
}

export interface MarkPaidInput {
  fundId: string;
  budgetHeadId: string;
}

export type SalaryStatus = "paid" | "pending";

export interface SalaryMonth {
  id: string;
  month: MonthKey;
  grossPoisha: number;
  deductionsPoisha: number;
  netPoisha: number;
  status: SalaryStatus;
  paidOn: DayKey | null;
}

export interface SalaryLine {
  label: string;
  kind: "earning" | "deduction";
  amountPoisha: number;
}

export interface Payslip extends SalaryMonth {
  person: PersonRef;
  title: string | null;
  entityId: EntityId;
  lines: SalaryLine[];
  /** "Bank transfer to account ending 4821". */
  paymentNote: string | null;
  /** Document Hub reference once the payslip is issued, "SOL-2026-PS-0412". */
  documentReference: string | null;
}

export interface FundExport {
  fileName: string;
  /** CSV text, UTF-8. Amounts in taka with two decimals. */
  csv: string;
}
