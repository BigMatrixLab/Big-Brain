import { z } from "zod";

export const NOTE_TITLE_MAX = 120;
export const NOTE_BODY_MAX = 100_000;

const noteTitle = z.string().trim().min(1, "Give the note a title.").max(NOTE_TITLE_MAX, `Titles can be up to ${NOTE_TITLE_MAX} characters.`);
const noteBody = z.string().max(NOTE_BODY_MAX, "Notes can be up to 100,000 characters. Split it into two notes.");

/** Null unlocks the note. A list locks it to the author and these people. */
const visibleTo = z.array(z.string().min(1).max(100)).min(1, "Choose at least one person, or unlock the note.").max(200).nullable();

export const createProjectNoteBody = z.object({
  title: noteTitle,
  body: noteBody,
  pinned: z.boolean().optional(),
  editableByOthers: z.boolean().optional(),
  visibleTo: visibleTo.optional(),
});

export const updateProjectNoteBody = z
  .object({
    title: noteTitle.optional(),
    body: noteBody.optional(),
    pinned: z.boolean().optional(),
    editableByOthers: z.boolean().optional(),
    visibleTo: visibleTo.optional(),
    autosave: z.boolean().optional(),
    expectedVersion: z.number().int().min(1),
  })
  .refine((v) => v.title !== undefined || v.body !== undefined || v.pinned !== undefined || v.editableByOthers !== undefined || v.visibleTo !== undefined, "Change at least one thing.");

export const restoreNoteVersionBody = z.object({ version: z.number().int().min(1), expectedVersion: z.number().int().min(1) });
