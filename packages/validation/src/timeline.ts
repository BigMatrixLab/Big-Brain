import { z } from "zod";

// Validation for the activity timelines (docs/01-product/connected-plan.md, Phase 4).

export const TIMELINE_DEFAULT_LIMIT = 30;
export const TIMELINE_MAX_LIMIT = 100;

/** ?before= (the previous page's nextCursor) and ?limit= (default 30, at most 100). */
export const timelineQuery = z.object({
  before: z.string().max(200, "That cursor is not valid.").optional(),
  limit: z.coerce.number().int("Use a whole number.").min(1, "Ask for at least 1 event.").max(TIMELINE_MAX_LIMIT, `Ask for ${TIMELINE_MAX_LIMIT} events or fewer.`).default(TIMELINE_DEFAULT_LIMIT),
});
