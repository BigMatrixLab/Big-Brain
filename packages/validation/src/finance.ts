import { z } from "zod";

// Local copies of the shared primitives in ./index, which re-exports this file (a circular import would hit the TDZ).
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-20.");
const monthKey = z.string().regex(/^\d{4}-\d{2}$/, "Use a month like 2026-11.");
const positivePoisha = z.number().int("Use whole poisha.").positive("Enter an amount above zero.");
const entityId = z.enum(["solutions", "lab"]);
const idString = z.string().min(1).max(100);

// Validation schemas for the finance module. Money is whole poisha. The date-in-future and
// closed-month rules need the clock and the database, so the API checks them after parsing.

export const budgetHeadName = z.enum(["Salary", "Equipment", "Travel", "Software", "Office", "Field work"], {
  error: "Pick a budget head from the list.",
});

export const financeEntityFilter = z.union([z.literal("all"), entityId]);

/** A receipt as the web sends it. `fileId` links an upload made with POST /v1/files/upload-url. */
export const financeFileInput = z.object({
  name: z.string().trim().min(1, "Attach the receipt.").max(200),
  sizeBytes: z.number().int().nonnegative(),
  contentType: z.string().max(120),
  fileId: idString.optional(),
});

export const transactionInput = z.object({
  direction: z.enum(["income", "expense"], { error: "Choose income or expense." }),
  occurredOn: dayKey,
  budgetHeadId: idString.nullish(),
  description: z.string().trim().min(1, "Write what the money was for.").max(300, "Keep the description under 300 characters."),
  counterparty: z.string().trim().max(200).nullish(),
  amountPoisha: positivePoisha,
  projectId: idString.nullish(),
  receipt: financeFileInput.nullish(),
  status: z.enum(["planned", "pending", "approved"], { error: "Pick planned, pending or approved." }).optional(),
  payeeUserId: idString.nullish(),
  receiptRef: z.string().trim().max(40, "Keep the receipt reference under 40 characters.").nullish(),
});

export const fundTag = z.enum(["lab_grant", "company_fund"], { error: "Pick Lab grant or Company fund." });
export const fundStatus = z.enum(["planned", "active", "closed"], { error: "Pick planned, active or closed." });

/** 2 to 8 capital letters or digits, starting with a letter. Typed lower case is accepted and upper-cased. */
export const fundCode = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(z.string().regex(/^[A-Z][A-Z0-9]{1,7}$/, "Use 2 to 8 letters or digits, starting with a letter, like HT."));

const categoryName = z.string().trim().min(1, "Name the category, like Equipment.").max(60, "Keep the category name under 60 characters.");
const optionalPoisha = z.number().int("Use whole poisha.").nonnegative("Enter zero or more.").nullish();

export const fundCategoryInput = z.object({
  name: categoryName,
  allocatedPoisha: optionalPoisha,
});

const fundFields = z.object({
  name: z.string().trim().min(3, "Write the project title, like HealthTech remote monitoring.").max(160),
  code: fundCode,
  tags: z.array(fundTag).min(1, "Tag the fund as a Lab grant, a Company fund or both.").max(2),
  entityId,
  type: z.enum(["grant", "investment", "client", "internal"], { error: "Pick the kind of money." }),
  source: z.string().trim().min(1, "Name the funder or source.").max(200),
  totalPoisha: z.number().int("Use whole poisha.").nonnegative("Enter zero or more."),
  startsOn: dayKey,
  endsOn: dayKey,
  status: fundStatus,
  projectId: idString.nullish(),
  piUserId: idString.nullish(),
  piName: z.string().trim().max(120).nullish(),
  raIds: z.array(idString).max(12, "Assign at most 12 RAs.").optional(),
  awardId: z.string().trim().max(80).nullish(),
});

const endsAfterStart = (v: { startsOn: string; endsOn: string }) => v.endsOn >= v.startsOn;
const END_MESSAGE = { message: "The end date must be on or after the start date.", path: ["endsOn"] };

export const fundInput = fundFields.refine(endsAfterStart, END_MESSAGE);

export const fundCreateInput = fundFields
  .extend({ categories: z.array(fundCategoryInput).max(20, "Add at most 20 categories.").optional() })
  .refine(endsAfterStart, END_MESSAGE);

export const voidTransactionInput = z.object({
  reason: z.string().trim().min(1, "Write why it is voided, for the history.").max(500),
});

export const reopenMonthInput = z.object({
  reason: z.string().trim().min(1, "Write why the month is reopened. It is kept in the audit log.").max(500),
});

export const monthParam = monthKey;

export const entityQuery = z.object({ entity: financeEntityFilter.optional() });

/** GET /v1/finance/overview: entity, fund tag and shown status. */
export const financeOverviewQuery = z.object({
  entity: financeEntityFilter.optional(),
  tag: z.enum(["all", "lab_grant", "company_fund"], { error: "Pick all, lab_grant or company_fund." }).optional(),
  status: z.enum(["all", "planned", "active", "closed"], { error: "Pick all, planned, active or closed." }).optional(),
});

/** POST /v1/finance/exports: records an Excel or PDF export the browser built (audit only). */
export const financeExportInput = financeOverviewQuery
  .extend({
    kind: z.enum(["fund", "overview"], { error: "Pick fund or overview." }),
    format: z.enum(["xlsx", "pdf"], { error: "Pick xlsx or pdf." }),
    fundId: idString.optional(),
  })
  .refine((v) => v.kind !== "fund" || Boolean(v.fundId), { message: "Name the fund that was exported.", path: ["fundId"] });

export const expenseRequestInput = z.object({
  purpose: z.string().trim().min(3, "Say what the money was for, in a few words.").max(300),
  amountPoisha: positivePoisha,
  expenseDate: dayKey,
  projectId: idString.nullish(),
  suggestedHead: budgetHeadName.nullish(),
  receipt: financeFileInput,
});

export const expenseRequestQuery = z.object({
  status: z.enum(["pending", "approved", "rejected", "paid"]).optional(),
  entity: financeEntityFilter.optional(),
  project: idString.optional(),
});

export const rejectRequestInput = z.object({
  reason: z.string().trim().min(1, "Write a reason so the requester knows what to fix.").max(500),
});

export const markPaidInput = z.object({
  fundId: idString,
  budgetHeadId: idString,
});

export const salaryUpsertInput = z.object({
  monthlyPoisha: positivePoisha,
  effectiveFrom: dayKey,
});

// ---------- Payroll (finance v2 plan, section 4) ----------

const realMonth = monthKey.refine((m) => Number(m.slice(5)) >= 1 && Number(m.slice(5)) <= 12, "Use a month like 2026-11.");

/** PUT /v1/people/:id/salary: a fixed monthly amount from the first of a month. */
export const salarySetInput = z.object({
  monthlyPoisha: positivePoisha.max(1_00_00_000_00, "Check the amount: that is more than one crore taka a month."),
  effectiveFrom: realMonth,
});

export const salaryPaymentMethod = z.enum(["bank_transfer", "cash", "cheque", "mobile_banking"], { error: "Pick how it was paid." });

const payFields = {
  month: realMonth,
  paidOn: dayKey,
  method: salaryPaymentMethod,
  note: z.string().trim().max(300, "Keep the note under 300 characters.").nullish(),
};

export const payrollPayInput = z.object({ ...payFields, fundId: idString.nullish() });

export const payrollBulkPayInput = z.object({
  ...payFields,
  items: z
    .array(z.object({ userId: idString, fundId: idString.nullish() }))
    .min(1, "Select at least one person.")
    .max(10, "Pay at most 10 people at a time."),
});

export const payrollPayslipInput = z.object({ month: realMonth });

export const payrollBulkPayslipInput = z.object({
  month: realMonth,
  userIds: z.array(idString).min(1, "Select at least one person.").max(3, "Generate at most 3 payslips at a time."),
});

export const payrollQuery = z.object({ month: realMonth.optional() });
