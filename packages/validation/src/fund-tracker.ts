import { z } from "zod";

// Validation for the Fund tracker. Local primitives, as in ./finance (no import from ./index).
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-20.");
const idString = z.string().min(1).max(100);
const entityId = z.enum(["solutions", "lab"]);

export const fundOpportunityType = z.enum(["grant", "fellowship", "award", "investment", "contract", "other"], {
  error: "Pick a type from the list.",
});

/** Stages a card can be put in directly. Approved only comes through approving, which opens the fund. */
export const openFundOpportunityStage = z.enum(["found", "applying", "applied", "rejected"], {
  error: "Pick Found, Applying, Applied or Rejected.",
});

export const fundOpportunityInput = z.object({
  title: z.string().trim().min(2, "Enter the call or programme name.").max(160, "Keep the title under 160 characters."),
  funder: z.string().trim().min(1, "Enter who gives the money.").max(160),
  type: fundOpportunityType,
  entityId,
  amountPoisha: z.number().int("Use whole poisha.").nonnegative("The amount cannot be negative."),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Pick a currency from the list.")
    .optional(),
  closesOn: dayKey.nullish(),
  link: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === "" || /^https?:\/\/\S+$/i.test(v), "Enter a web address starting with https://.")
    .nullish(),
  ownerId: idString.nullish(),
  assigneeIds: z.array(idString).max(20, "Assign up to 20 people.").optional(),
  projectId: idString.nullish(),
  notes: z.string().trim().max(2000, "Keep notes under 2,000 characters.").nullish(),
  stage: openFundOpportunityStage.optional(),
});

export const moveFundOpportunityInput = z.object({
  stage: openFundOpportunityStage,
  index: z.number().int().nonnegative().optional(),
  reason: z.string().trim().max(300).nullish(),
});

export const approveFundOpportunityInput = z
  .object({
    name: z.string().trim().min(2, "Enter the project title.").max(120).optional(),
    totalPoisha: z.number().int("Use whole poisha.").nonnegative("The award cannot be negative."),
    startsOn: dayKey,
    endsOn: dayKey,
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z0-9]{2,8}$/, "Use 2 to 8 letters or digits, like HT.")
      .nullish()
      .or(z.literal("").transform(() => null)),
  })
  .superRefine((v, ctx) => {
    if (v.endsOn < v.startsOn) ctx.addIssue({ code: "custom", path: ["endsOn"], message: "The end date must be on or after the start date." });
  });

export const fundOpportunityQuery = z.object({
  entity: z.enum(["all", "solutions", "lab"]).optional(),
  /** "true" lists the archived calls instead. */
  archived: z.enum(["true", "false"]).optional(),
});

export const addFundOpportunityFileInput = z.object({
  kind: z.enum(["call", "draft", "submitted", "other"], { error: "Pick what the file is." }),
  file: z.object({
    name: z.string().trim().min(1, "Attach a file.").max(200),
    sizeBytes: z.number().int().nonnegative(),
    contentType: z.string().max(120),
    fileId: idString.optional(),
  }),
});

/** Who may use the Fund tracker besides Superadmins: the whole list, replacing the old one. */
export const fundTrackerAccessInput = z.object({
  userIds: z.array(idString).max(200, "Give access to at most 200 people."),
});
