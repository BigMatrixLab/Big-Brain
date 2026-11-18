import { z } from "zod";
// Not imported from ./index: index re-exports this file, so a cycle would leave these undefined.
const entityId = z.enum(["solutions", "lab"]);
const idString = z.string().min(1).max(100);

// Validation schemas for the logbook module.

export const logBookSaveSchema = z.object({
  lines: z
    .array(z.object({ id: z.string().max(100).optional().default(""), text: z.string().max(5000, "Keep each line under 500 characters. Split long lines in two.") }), "Send the lines as a list.")
    .max(200, "A week can have at most 60 lines. Merge some lines."),
  submit: z.boolean().optional().default(false),
});

export const logBookWeeksQuerySchema = z.object({
  count: z.coerce.number().int().min(1).max(60).optional().default(10),
});

export const logBookGridQuerySchema = z.object({
  entity: z.union([z.literal("all"), entityId]).optional(),
  weeks: z.coerce.number().int().refine((n) => n === 6 || n === 10, "Show 6 or 10 weeks.").optional().default(6),
});

export const logBookRemindSchema = z.object({
  entity: z.union([z.literal("all"), entityId]).optional(),
});

export const logBookPersonParam = idString;

export type LogBookSaveBody = z.infer<typeof logBookSaveSchema>;
