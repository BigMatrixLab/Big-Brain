import { z } from "zod";

// Validation for the project hub endpoints (docs/07-api, "Projects"). Local primitives, as in ./leave.
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-20.");

/** Most days one availability request may cover. */
export const AVAILABILITY_MAX_DAYS = 62;
/** Most Log Book weeks one mentions request may cover. */
export const MENTIONS_MAX_WEEKS = 12;

/** GET /v1/projects/:id/availability. At most 62 days, counting both ends. */
export const projectAvailabilityQuery = z
  .object({ from: dayKey, to: dayKey })
  .superRefine((v, ctx) => {
    const days = (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`)) / 86_400_000 + 1;
    if (Number.isNaN(days)) ctx.addIssue({ code: "custom", path: ["from"], message: "Use real dates like 2026-11-20." });
    else if (days < 1) ctx.addIssue({ code: "custom", path: ["to"], message: "The end date must be on or after the start date." });
    else if (days > AVAILABILITY_MAX_DAYS) ctx.addIssue({ code: "custom", path: ["to"], message: `Ask for ${AVAILABILITY_MAX_DAYS} days or fewer at a time.` });
  });

/** GET /v1/projects/:id/logbook-mentions. Default 4 weeks, at most 12. */
export const projectLogbookMentionsQuery = z.object({
  weeks: z.coerce.number().int("Use a whole number of weeks.").min(1, "Ask for at least 1 week.").max(MENTIONS_MAX_WEEKS, `Ask for ${MENTIONS_MAX_WEEKS} weeks or fewer.`).default(4),
});
