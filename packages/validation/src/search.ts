import { z } from "zod";

// Validation for GET /v1/search (docs/01-product/connected-plan.md, Phase 4).
const SHORT = "Type at least 2 characters to search.";
const LONG = "Keep the search to 80 characters or fewer.";

/** ?q= trimmed, 2 to 80 characters. */
export const searchQuery = z.object({
  q: z
    .string()
    .default("")
    .transform((v) => v.trim())
    .pipe(z.string().min(2, SHORT).max(80, LONG)),
});
