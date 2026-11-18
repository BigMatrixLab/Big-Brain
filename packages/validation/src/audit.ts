import { z } from "zod";

// Validation schemas for the audit module (docs/07-api/README.md, "Audit log").
// Defined without importing ./index: index re-exports this file, and a cycle would leave the helpers unset.

const idString = z.string().min(1).max(100);
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-20.");
/** The web client may send empty strings for cleared filters; they count as not set. */
const blank = (v: unknown) => (v === "" ? undefined : v);

const filterShape = {
  actorId: z.preprocess(blank, idString.optional()),
  action: z.preprocess(blank, z.string().regex(/^[a-z_]+\.[a-z_]+$/, "Choose an action from the list.").optional()),
  from: z.preprocess(blank, dayKey.optional()),
  to: z.preprocess(blank, dayKey.optional()),
  q: z.preprocess(blank, z.string().max(200).optional()),
  personId: z.preprocess(blank, idString.optional()),
};

const orderedDays = {
  message: "The start date is after the end date. Swap them and try again.",
  path: ["from"],
};

/** GET /v1/audit-log/export */
export const auditExportQuery = z.object(filterShape).refine((v) => !v.from || !v.to || v.from <= v.to, orderedDays);

/** GET /v1/audit-log */
export const auditListQuery = z
  .object({
    ...filterShape,
    cursor: z.preprocess(blank, z.string().max(200).optional()),
    limit: z.preprocess(blank, z.coerce.number().int().min(1).max(100).optional()),
  })
  .refine((v) => !v.from || !v.to || v.from <= v.to, orderedDays);
