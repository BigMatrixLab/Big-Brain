import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { id, softDelete, stamps } from "./columns";

// Tables for the finance module (docs/08-database/README.md). Owned by apps/api/src/modules/finance.
// Money is integer poisha. Totals are SQL sums over rows with voided_at IS NULL, never stored.

export const funds = sqliteTable("funds", {
  id: id(),
  name: text("name").notNull(),
  type: text("type", { enum: ["grant", "investment", "client", "internal"] }).notNull(),
  source: text("source").notNull(),
  /** "solutions" or "lab". */
  entityScope: text("entity_scope").notNull(),
  totalPoisha: integer("total_poisha").notNull(),
  startsOn: text("starts_on").notNull(),
  endsOn: text("ends_on").notNull(),
  status: text("status", { enum: ["active", "closed"] }).notNull().default("active"),
  /** Short fund code for expense numbers: "HT" gives EXP-HT-001. Unique when set. */
  code: text("code"),
  /** Principal investigator: a Big Brain person, or `piName` for an outside PI. */
  piUserId: text("pi_user_id"),
  piName: text("pi_name"),
  /** Funder's award or grant id, "NIH-R01-HT-2026". */
  awardId: text("award_id"),
  /** The Big Brain project the fund pays for, when there is one. */
  projectId: text("project_id"),
  ...stamps,
}, (t) => [uniqueIndex("funds_code_idx").on(t.code)]);

/** People assigned to a fund. Role "ra" for assigned research assistants, in the order they were listed. */
export const fundPeople = sqliteTable(
  "fund_people",
  {
    fundId: text("fund_id").notNull(),
    userId: text("user_id").notNull(),
    role: text("role", { enum: ["ra"] }).notNull(),
    position: integer("position").notNull().default(0),
    /** The RA's monthly salary from this fund. Null when not set. Each RA can be paid differently. */
    monthlySalaryPoisha: integer("monthly_salary_poisha"),
  },
  (t) => [primaryKey({ columns: [t.fundId, t.userId, t.role] })],
);

export const fundHistory = sqliteTable(
  "fund_history",
  {
    id: id(),
    fundId: text("fund_id").notNull(),
    action: text("action").notNull(),
    oldValue: text("old_value", { mode: "json" }),
    newValue: text("new_value", { mode: "json" }),
    changedBy: text("changed_by").notNull(),
    changedAt: integer("changed_at").notNull(),
  },
  (t) => [index("fund_history_fund_idx").on(t.fundId)],
);

export const fundProjects = sqliteTable("fund_projects", { fundId: text("fund_id").notNull(), projectId: text("project_id").notNull() }, (t) => [
  primaryKey({ columns: [t.fundId, t.projectId] }),
]);

/** Agreements and award letters. Files have ownerModule "fund". */
export const fundFiles = sqliteTable("fund_files", { fundId: text("fund_id").notNull(), fileId: text("file_id").notNull() }, (t) => [
  primaryKey({ columns: [t.fundId, t.fileId] }),
]);

export const budgetHeads = sqliteTable(
  "budget_heads",
  {
    id: id(),
    fundId: text("fund_id").notNull(),
    name: text("name").notNull(),
    allocatedPoisha: integer("allocated_poisha").notNull(),
  },
  (t) => [index("budget_heads_fund_idx").on(t.fundId)],
);

export const budgetHeadHistory = sqliteTable(
  "budget_head_history",
  {
    id: id(),
    budgetHeadId: text("budget_head_id").notNull(),
    action: text("action").notNull(),
    oldValue: text("old_value", { mode: "json" }),
    newValue: text("new_value", { mode: "json" }),
    changedBy: text("changed_by").notNull(),
    changedAt: integer("changed_at").notNull(),
  },
  (t) => [index("budget_head_history_idx").on(t.budgetHeadId)],
);

export const transactions = sqliteTable(
  "transactions",
  {
    id: id(),
    fundId: text("fund_id").notNull(),
    /** Expenses only. */
    budgetHeadId: text("budget_head_id"),
    direction: text("direction", { enum: ["income", "expense"] }).notNull(),
    amountPoisha: integer("amount_poisha").notNull(),
    occurredOn: text("occurred_on").notNull(),
    description: text("description").notNull(),
    counterparty: text("counterparty"),
    receiptFileId: text("receipt_file_id"),
    projectId: text("project_id"),
    expenseRequestId: text("expense_request_id"),
    salaryPaymentId: text("salary_payment_id"),
    /** Expenses only: "EXP-HT-001", numbered per fund from the fund code. Null while the fund has no code. */
    expenseNo: text("expense_no"),
    /** Receipt reference typed for paper receipts or invoices, "RCP-2001". */
    receiptRef: text("receipt_ref"),
    enteredBy: text("entered_by").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    updatedBy: text("updated_by"),
    voidedAt: integer("voided_at"),
    voidedBy: text("voided_by"),
    voidReason: text("void_reason"),
  },
  (t) => [
    index("transactions_fund_idx").on(t.fundId, t.occurredOn),
    index("transactions_day_idx").on(t.occurredOn),
    index("transactions_request_idx").on(t.expenseRequestId),
    uniqueIndex("transactions_expense_no_idx").on(t.fundId, t.expenseNo),
  ],
);

export const transactionHistory = sqliteTable(
  "transaction_history",
  {
    id: id(),
    transactionId: text("transaction_id").notNull(),
    action: text("action", { enum: ["created", "edited", "voided"] }).notNull(),
    oldValue: text("old_value", { mode: "json" }),
    newValue: text("new_value", { mode: "json" }),
    changedBy: text("changed_by").notNull(),
    changedAt: integer("changed_at").notNull(),
  },
  (t) => [index("transaction_history_idx").on(t.transactionId)],
);

/** One row per month that was ever closed; a month without a row is open. */
export const financeMonths = sqliteTable("finance_months", {
  month: text("month").primaryKey(),
  status: text("status", { enum: ["open", "closed"] }).notNull(),
  closedAt: integer("closed_at"),
  closedBy: text("closed_by"),
  reopenedAt: integer("reopened_at"),
  reopenedBy: text("reopened_by"),
  reopenReason: text("reopen_reason"),
});

export const financeMonthHistory = sqliteTable(
  "finance_month_history",
  {
    id: id(),
    month: text("month").notNull(),
    action: text("action", { enum: ["closed", "reopened"] }).notNull(),
    reason: text("reason"),
    actedBy: text("acted_by").notNull(),
    actedAt: integer("acted_at").notNull(),
  },
  (t) => [index("finance_month_history_idx").on(t.month)],
);

export const expenseRequests = sqliteTable(
  "expense_requests",
  {
    id: id(),
    /** Human-facing number, "EXP-0187". */
    reference: text("reference").notNull(),
    requesterId: text("requester_id").notNull(),
    entityId: text("entity_id").notNull(),
    amountPoisha: integer("amount_poisha").notNull(),
    purpose: text("purpose").notNull(),
    spentOn: text("spent_on").notNull(),
    projectId: text("project_id"),
    /** What the money is for when there is no project. Exactly one of project_id and project_other is set. */
    projectOther: text("project_other"),
    /** "data_collection", "transportation", "equipment" or "other". Null on rows from before categories; read from suggested_head. */
    category: text("category", { enum: ["data_collection", "transportation", "equipment", "other"] }),
    suggestedHead: text("suggested_head"),
    receiptFileId: text("receipt_file_id"),
    status: text("status", { enum: ["pending", "approved", "rejected", "paid"] }).notNull(),
    decidedBy: text("decided_by"),
    decidedAt: integer("decided_at"),
    rejectionReason: text("rejection_reason"),
    fundId: text("fund_id"),
    budgetHeadId: text("budget_head_id"),
    transactionId: text("transaction_id"),
    paidBy: text("paid_by"),
    paidAt: integer("paid_at"),
    submittedAt: integer("submitted_at").notNull(),
    ...softDelete,
  },
  (t) => [
    uniqueIndex("expense_requests_reference_idx").on(t.reference),
    index("expense_requests_requester_idx").on(t.requesterId),
    index("expense_requests_status_idx").on(t.status),
    index("expense_requests_project_idx").on(t.projectId),
  ],
);

export const expenseRequestHistory = sqliteTable(
  "expense_request_history",
  {
    id: id(),
    expenseRequestId: text("expense_request_id").notNull(),
    action: text("action", { enum: ["submitted", "withdrawn", "restored", "approved", "rejected", "paid"] }).notNull(),
    actorId: text("actor_id").notNull(),
    comment: text("comment"),
    at: integer("at").notNull(),
  },
  (t) => [index("expense_request_history_idx").on(t.expenseRequestId)],
);

/** Fixed monthly salary; a new row for each change. Never written to logs. */
export const salaries = sqliteTable(
  "salaries",
  {
    id: id(),
    userId: text("user_id").notNull(),
    monthlyPoisha: integer("monthly_poisha").notNull(),
    /** First Dhaka day the amount applies, "2026-07-01". */
    effectiveFrom: text("effective_from").notNull(),
  },
  (t) => [index("salaries_user_idx").on(t.userId, t.effectiveFrom)],
);

export const salaryPayments = sqliteTable(
  "salary_payments",
  {
    id: id(),
    userId: text("user_id").notNull(),
    month: text("month").notNull(),
    grossPoisha: integer("gross_poisha").notNull(),
    deductionsPoisha: integer("deductions_poisha").notNull(),
    /** Net. */
    amountPoisha: integer("amount_poisha").notNull(),
    lines: text("lines", { mode: "json" }).$type<{ label: string; kind: "earning" | "deduction"; amountPoisha: number }[]>().notNull(),
    fundId: text("fund_id"),
    budgetHeadId: text("budget_head_id"),
    paidOn: text("paid_on").notNull(),
    paymentNote: text("payment_note"),
    transactionId: text("transaction_id"),
    payslipDocumentId: text("payslip_document_id"),
  },
  (t) => [uniqueIndex("salary_payments_user_month_idx").on(t.userId, t.month)],
);
