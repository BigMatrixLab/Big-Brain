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
});

export const voidTransactionInput = z.object({
  reason: z.string().trim().min(1, "Write why it is voided, for the history.").max(500),
});

export const reopenMonthInput = z.object({
  reason: z.string().trim().min(1, "Write why the month is reopened. It is kept in the audit log.").max(500),
});

export const monthParam = monthKey;

export const entityQuery = z.object({ entity: financeEntityFilter.optional() });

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
