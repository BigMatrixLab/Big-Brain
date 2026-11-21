import type { EntityId, PersonRef } from "./core";
import type { SalaryPaymentMethod } from "./payroll";

// Types for the Finance module (docs/01-product/feature-plan.md, Finance).
// Money is always integer poisha (1 taka = 100 poisha). Calendar days are
// "YYYY-MM-DD" and months "YYYY-MM", both in Dhaka time.

/** "2026-10". */
export type MonthKey = string;

/** "2026-10-14". */
export type DayKey = string;

/** Budget heads a requester may suggest. Fund categories (budget heads) can have any name. */
export type BudgetHeadName = "Salary" | "Equipment" | "Travel" | "Software" | "Office" | "Field work";

/** A fund's tags. A fund can carry both. */
export type FundTag = "lab_grant" | "company_fund";

/** Set by a Superadmin. */
export type FundStatus = "planned" | "active" | "closed";

/** Expense register status. Only approved rows count in totals; void rows count for nothing. */
export type TransactionStatus = "planned" | "pending" | "approved" | "void";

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
  /** Category name, "RA salary", "Equipment". */
  name: string;
  /** Optional limit set by the funder; null means no limit. */
  allocatedPoisha: number | null;
  /** Sum of approved expenses. Computed, never stored. */
  spentPoisha: number;
  /** allocated - spent. Negative when over budget; null without a limit. */
  remainingPoisha: number | null;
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
  /** Short code used in expense numbers, "HT". Null until a Superadmin sets one. */
  code: string | null;
  tags: FundTag[];
  /** Stored status. */
  status: FundStatus;
  /** Status shown: closed when set, otherwise planned before the start date and active from it. */
  effectiveStatus: FundStatus;
  /** Principal investigator in Big Brain, or null with `piName` for an outside PI. */
  pi: PersonRef | null;
  piName: string | null;
  /** Assigned research assistants, in order. */
  ras: PersonRef[];
  awardId: string | null;
  project: { id: string; name: string } | null;
}

/** Fields a Superadmin sets when creating or editing a fund. */
export interface FundInput {
  name: string;
  code: string;
  tags: FundTag[];
  entityId: EntityId;
  type: FundType;
  source: string;
  totalPoisha: number;
  startsOn: DayKey;
  endsOn: DayKey;
  status: FundStatus;
  projectId?: string | null;
  piUserId?: string | null;
  piName?: string | null;
  raIds?: string[];
  awardId?: string | null;
}

/** Create only: the first categories. Left out, a Lab grant gets the sheet's five. */
export interface FundCreateInput extends FundInput {
  categories?: { name: string; allocatedPoisha?: number | null }[];
}

export interface FundCategoryInput {
  name: string;
  allocatedPoisha?: number | null;
}

/** One row of the category summary. */
export interface FundCategorySummary {
  id: string;
  name: string;
  allocatedPoisha: number | null;
  /** Approved expenses. */
  spentPoisha: number;
  /** Share of the fund's total spent, in basis points (2500 = 25.00%). */
  shareBasisPoints: number;
  /** Removed categories stay listed while they hold spending. */
  removed: boolean;
}

/** The sheet's computed block. */
export interface FundSheetSummary {
  awardPoisha: number;
  /** Approved expenses only. */
  spentPoisha: number;
  /** award - spent. */
  remainingPoisha: number;
  /** spent as a share of award, in basis points (1234 = 12.34%). */
  utilisationBasisPoints: number;
  /** Planned and pending expenses, not counted in spent. */
  plannedPoisha: number;
  pendingPoisha: number;
  categories: FundCategorySummary[];
}

export type TransactionDirection = "income" | "expense";

export interface FinanceTransaction {
  id: string;
  fundId: string;
  direction: TransactionDirection;
  occurredOn: DayKey;
  /** Expenses always have a head; income never does. */
  budgetHeadId: string | null;
  budgetHeadName: string | null;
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
  /** Expenses only, "EXP-HT-001". Null until the fund has a code. */
  expenseNo: string | null;
  /** A Big Brain person who was paid (an RA's salary). The name shows in `counterparty`. */
  payee: PersonRef | null;
  /** "RCP-2001". */
  receiptRef: string | null;
  status: TransactionStatus;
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
  /** Expenses: planned, pending or approved (default). Void through voidTransaction. */
  status?: Exclude<TransactionStatus, "void">;
  /** A Big Brain person paid; their name is used as the payee when `counterparty` is empty. */
  payeeUserId?: string | null;
  /** Typed for paper receipts. Left empty, one is generated when a receipt is attached. */
  receiptRef?: string | null;
}

export interface FundSheet {
  fund: Fund;
  /** Award, spent, remaining, utilisation and the category summary. */
  summary: FundSheetSummary;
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
  byHead: { name: string; spentPoisha: number; allocatedPoisha: number }[];
  /** Latest month that is closed with every earlier month closed too. */
  closedThrough: MonthKey | null;
  /** Filters applied to `funds`, `months`, `byHead` and the portfolio. */
  tag: FundTagFilter;
  status: FundStatusFilter;
  keyFigures: PortfolioKeyFigures;
  /** Master funding portfolio: one row per listed fund, in creation order, and the total row. */
  portfolio: { rows: PortfolioRow[]; total: PortfolioTotals };
  /** Portfolio expense breakdown by category. */
  categories: PortfolioCategoryBreakdown;
}

export type FundTagFilter = "all" | FundTag;
export type FundStatusFilter = "all" | FundStatus;

export interface FinanceOverviewQuery {
  entity?: FinanceEntityFilter;
  tag?: FundTagFilter;
  status?: FundStatusFilter;
}

/** The overview's key figures (the owner's Overview sheet). Spent counts approved expenses only. */
export interface PortfolioKeyFigures {
  /** "Across all awards". */
  totalAwardPoisha: number;
  /** "Cumulative incurred". */
  totalSpentPoisha: number;
  /** "Total unspent": award - spent. */
  remainingPoisha: number;
  /** "Budget utilisation", basis points. */
  burnRateBasisPoints: number;
  /** "Funded grants": listed funds that are active. */
  activeProjects: number;
  /** "Items awaiting review": pending expense rows plus pending expense requests. */
  pendingApprovals: number;
  pendingExpenses: number;
  pendingExpensesPoisha: number;
  /** Requests are not tied to a fund until paid, so they follow the entity filter only. */
  pendingRequests: number;
  pendingRequestsPoisha: number;
}

export interface PortfolioRow {
  fundId: string;
  name: string;
  code: string | null;
  tags: FundTag[];
  /** Status shown (effective). */
  status: FundStatus;
  pi: PersonRef | null;
  piName: string | null;
  ras: PersonRef[];
  startsOn: DayKey;
  endsOn: DayKey;
  awardPoisha: number;
  /** Approved expenses. */
  spentPoisha: number;
  /** Pending expense rows, not in spent. */
  pendingPoisha: number;
  remainingPoisha: number;
  /** spent as a share of award, basis points. */
  burnedBasisPoints: number;
}

export interface PortfolioTotals {
  awardPoisha: number;
  spentPoisha: number;
  pendingPoisha: number;
  remainingPoisha: number;
  burnedBasisPoints: number;
}

export interface PortfolioCategoryBreakdown {
  /** Columns, one per listed fund. */
  funds: { id: string; name: string; code: string | null }[];
  /** The sheet's five Lab grant categories first, then other categories in use. */
  rows: { name: string; byFund: number[]; totalPoisha: number; shareBasisPoints: number }[];
  totalsByFund: number[];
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
  /** Head the requester suggested, if any. The Superadmin picks the real one when paying. */
  suggestedHead: BudgetHeadName | null;
  receipt: FinanceFile;
  status: ExpenseRequestStatus;
  decidedBy: PersonRef | null;
  decidedAt: string | null;
  /** Reason given when rejecting. */
  rejectionReason: string | null;
  paidAt: string | null;
  /** Where it was paid from, once paid. */
  paidFrom: { fundId: string; fundName: string; budgetHeadId: string; budgetHeadName: string } | null;
  transactionId: string | null;
}

export interface ExpenseRequestInput {
  purpose: string;
  amountPoisha: number;
  expenseDate: DayKey;
  projectId?: string | null;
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
  heads: BudgetHeadName[];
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
  /** The issued payslip document; the web opens its print view (the rendered PDF). */
  documentId: string | null;
  /** How it was paid, once paid through payroll. */
  method: SalaryPaymentMethod | null;
}

export interface FundExport {
  fileName: string;
  /** CSV text, UTF-8. Amounts in taka with two decimals. */
  csv: string;
}

/** An Excel or PDF export the browser built, recorded for the audit log (POST /v1/finance/exports). */
export interface FinanceExportRecord extends FinanceOverviewQuery {
  kind: "fund" | "overview";
  format: "xlsx" | "pdf";
  /** Required when `kind` is "fund". */
  fundId?: string;
}
