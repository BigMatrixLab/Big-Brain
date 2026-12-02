import { z } from "zod";
import { AVAILABILITY_MAX_DAYS } from "./projects-hub";

// Validation for the cross-module endpoints (docs/01-product/connected-plan.md, Phase 3).
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-20.");

/** Most people one leave availability request may ask about. */
export const AVAILABILITY_MAX_PEOPLE = 50;

/**
 * GET /v1/leave/availability?userIds=a,b,c&from=&to=. A comma-separated list of 1 to 50 ids (blanks and
 * repeats are dropped) and at most 62 days, counting both ends.
 */
export const leaveAvailabilityQuery = z
  .object({
    userIds: z
      .string({ message: "Say which people to check." })
      .transform((v) => [...new Set(v.split(",").map((id) => id.trim()).filter(Boolean))])
      .pipe(
        z
          .array(z.string().max(100))
          .min(1, "Say which people to check.")
          .max(AVAILABILITY_MAX_PEOPLE, `Ask about ${AVAILABILITY_MAX_PEOPLE} people or fewer at a time.`),
      ),
    from: dayKey,
    to: dayKey,
  })
  .superRefine((v, ctx) => {
    const days = (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / 86_400_000 + 1;
    if (Number.isNaN(days)) ctx.addIssue({ code: "custom", path: ["from"], message: "Use real dates like 2026-11-20." });
    else if (days < 1) ctx.addIssue({ code: "custom", path: ["to"], message: "The end date must be on or after the start date." });
    else if (days > AVAILABILITY_MAX_DAYS) ctx.addIssue({ code: "custom", path: ["to"], message: `Ask for ${AVAILABILITY_MAX_DAYS} days or fewer at a time.` });
  });
