import { z } from "zod";

// Validation for the AI writing helper (docs/07-api/README.md, "AI").

/** The longest text the helper takes: a long card description or message. */
export const AI_TEXT_MAX = 4000;

export const aiImproveInput = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Write something first, then ask for help.")
    .max(AI_TEXT_MAX, `Keep the text under ${AI_TEXT_MAX} characters.`),
  /** "fix" corrects spelling and grammar only. "polish" also smooths the wording. */
  mode: z.enum(["fix", "polish"]).default("fix"),
});
export type AiImproveInput = z.infer<typeof aiImproveInput>;
