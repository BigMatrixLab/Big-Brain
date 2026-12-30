import { z } from "zod";

/*
 * Shared Zod schemas. apps/api validates every external input with these, and
 * apps/web can reuse them in forms. One file per module (./projects.ts ...),
 * re-exported here. Messages say how to fix the problem.
 */

/** Dhaka calendar day, "2026-11-20". */
export const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-20.");
/** Month, "2026-11". */
export const monthKey = z.string().regex(/^\d{4}-\d{2}$/, "Use a month like 2026-11.");
/** UTC ISO 8601 timestamp. */
export const isoInstant = z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Use a valid date and time.");
/** Money in whole poisha (1 taka = 100 poisha). Never floats. */
export const poisha = z.number().int("Use whole poisha.").nonnegative("Amounts cannot be negative.");
export const positivePoisha = z.number().int("Use whole poisha.").positive("Enter an amount above zero.");
export const entityId = z.enum(["solutions", "lab"]);
export const level = z.enum(["member", "admin", "superadmin"]);
export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Enter a hex code with six digits, such as #0e7490.");
export const email = z.string().trim().toLowerCase().email("Enter an email address like name@big-matrix.com.");
export const nonEmpty = (field: string, max = 200) =>
  z.string().trim().min(1, `Enter ${field}.`).max(max, `Keep ${field} under ${max} characters.`);
export const idString = z.string().min(1).max(100);

/** ?cursor=&limit= on paged lists (default 50, max 100). */
export const pageQuery = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export * from "./modules";
export * from "./personal-order";
