import { z } from "zod";

// Validation schemas for the Git Organizer. Messages say how to fix the problem.

const idString = z.string().min(1).max(100);
const note = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters.`)
    .nullish()
    .transform((v) => (v === undefined ? undefined : v || null));

export const gitProjectInput = z.object({
  name: z.string({ error: "Enter a name." }).trim().min(1, "Enter a name.").max(80, "Keep the name under 80 characters."),
  description: note(300),
  opsProjectId: idString.nullish(),
});

/** Left out: unchanged. Null: cleared. */
export const gitRepositoryInput = z.object({
  environment: z.enum(["production", "staging", "development"]).nullish(),
  version: z.enum(["current", "old"]).nullish(),
  note: note(200),
});

/** Files repositories into a git project, or back to Unsorted (null). */
export const gitPlaceInput = z.object({
  repositoryIds: z.array(idString).min(1, "Pick at least one repository.").max(500, "Move at most 500 repositories at once."),
  gitProjectId: idString.nullable(),
});

export const gitLinkedQuery = z.object({ projectId: idString });

/** Everyone who may use the Git Organizer, replacing the old list. */
export const gitOrganizerAccessInput = z.object({
  userIds: z.array(idString).max(500, "Give access to at most 500 people."),
});
