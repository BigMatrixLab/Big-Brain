import { z } from "zod";

// Validation for the feedback form (docs/07-api/README.md, "Feedback").

export const FEEDBACK_KINDS = ["bug", "idea", "other"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_KIND_WORD: Record<FeedbackKind, string> = { bug: "Bug", idea: "Idea", other: "Other" };

/** The project that receives feedback cards, found by name (case does not matter). */
export const FEEDBACK_PROJECT_NAME = "Big-Matrix OPS Development";

export const feedbackBody = z.object({
  kind: z.enum(FEEDBACK_KINDS, { message: "Choose Bug, Idea or Other." }),
  title: z.string().trim().min(3, "Write a short title, at least 3 characters.").max(120, "Keep the title to 120 characters or fewer."),
  details: z.string().trim().max(4000, "Keep the details to 4,000 characters or fewer.").default(""),
  /** The page the person was on, "/projects/board/?id=...". Optional. */
  page: z.string().trim().max(300).optional(),
});
export type FeedbackBody = z.infer<typeof feedbackBody>;
