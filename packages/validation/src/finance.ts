import { z } from "zod";

// Local copies of the shared primitives in ./index, which re-exports this file (a circular import would hit the TDZ).
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-20.");
const monthKey = z.string().regex(/^\d{4}-\d{2}$/, "Use a month like 2026-11.");
const positivePoisha = z.number().int("Use whole poisha.").positive("Enter an amount above zero.");
const entityId = z.enum(["solutions", "lab"]);
const idString = z.string().min(1).max(100);

// Validation schemas for the finance module. Money is whole poisha. The date-in-future and
// closed-month rules need the clock and the database, so the API checks them after parsing.

export const budgetHeadName = z.enum(["Salary", "Equipment", "Travel", "Software", "Office", "Field work", "RA salary", "Data collection", "Transportation", "Others"], {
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
  receiptRef: z.string().trim().max(60, "Keep the receipt ref under 60 characters.").nullish(),
});

/** A fund or grant: the finance sheet's project details, award and budget per category. */
export const fundInput = z
  .object({
    name: z.string().trim().min(2, "Enter the project title.").max(120, "Keep the title under 120 characters."),
    type: z.enum(["grant", "investment", "client", "internal"], { error: "Choose the kind of fund." }),
    source: z.string().trim().min(1, "Enter the funder or source, like \"ICT Division\".").max(200),
    entityId,
    totalPoisha: z.number().int("Use whole poisha.").nonnegative("The award cannot be negative."),
    startsOn: dayKey,
    endsOn: dayKey,
    status: z.enum(["active", "closed"]).optional(),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{2,8}$/, "Use 2 to 8 letters or digits, like HT.")
      .nullish()
      .or(z.literal("").transform(() => null)),
    projectId: idString.nullish(),
    piUserId: idString.nullish(),
    piName: z.string().trim().max(120).nullish(),
    assistantIds: z.array(idString).max(10, "Assign up to 10 people.").optional(),
    assistantSalaries: z.record(idString, z.number().int("Use whole poisha.").nonnegative("A salary cannot be negative.").nullable()).optional(),
    awardId: z.string().trim().max(80, "Keep the award id under 80 characters.").nullish(),
    heads: z
      .array(z.object({ id: idString.optional(), name: budgetHeadName, allocatedPoisha: z.number().int("Use whole poisha.").nonnegative("A budget cannot be negative.") }))
      .max(12)
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.endsOn < value.startsOn) ctx.addIssue({ code: "custom", path: ["endsOn"], message: "The end date must be on or after the start date." });
    const names = (value.heads ?? []).map((h) => h.name);
    if (new Set(names).size !== names.length) ctx.addIssue({ code: "custom", path: ["heads"], message: "Each category appears once." });
    const people = value.assistantIds ?? [];
    if (new Set(people).size !== people.length) ctx.addIssue({ code: "custom", path: ["assistantIds"], message: "Each person appears once." });
    // A salary is for an assigned RA: with the list given, every salary must belong to someone on it.
    if (value.assistantIds && Object.keys(value.assistantSalaries ?? {}).some((id) => !people.includes(id))) {
      ctx.addIssue({ code: "custom", path: ["assistantSalaries"], message: "Set salaries only for the assigned RAs." });
    }
  });

export const voidTransactionInput = z.object({
  reason: z.string().trim().min(1, "Write why it is voided, for the history.").max(500),
});

export const reopenMonthInput = z.object({
  reason: z.string().trim().min(1, "Write why the month is reopened. It is kept in the audit log.").max(500),
});

export const monthParam = monthKey;

export const entityQuery = z.object({ entity: financeEntityFilter.optional() });

export const requestCategory = z.enum(["data_collection", "transportation", "equipment", "other"], {
  error: "Pick what the money is for: Data collection, Transportation, Equipment or Others.",
});

/** A project, or Other with a short note. One of the two, never neither and never both. */
export const expenseRequestInput = z
  .object({
    purpose: z.string().trim().min(3, "Say what the money was for, in a few words.").max(300),
    amountPoisha: positivePoisha,
    expenseDate: dayKey,
    category: requestCategory,
    projectId: idString.nullish(),
    projectOther: z.string().trim().max(120, "Keep it under 120 characters.").nullish(),
    suggestedHead: budgetHeadName.nullish(),
    receipt: financeFileInput,
  })
  .superRefine((value, ctx) => {
    const other = value.projectOther ?? "";
    if (value.projectId && other) ctx.addIssue({ code: "custom", path: ["projectOther"], message: "Pick a project or Other, not both." });
    if (!value.projectId && other.length < 2) ctx.addIssue({ code: "custom", path: ["projectOther"], message: "Pick a project, or choose Other and say what the money is for." });
  });

export const expenseAccountQuery = z.object({
  entity: financeEntityFilter.optional(),
  project: idString.optional(),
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
