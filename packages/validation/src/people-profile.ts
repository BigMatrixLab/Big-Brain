import { z } from "zod";

// Schemas for Superadmin profile edits and offboarding (docs/07-api, "People").
// Not imported from ./index: index re-exports this file, and a cycle would leave these undefined at load.
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-04.");
const id = z.string().min(1).max(100);

export const personProfileEditBody = z.object({
  /** The sign-in email. Lowercased, as sign-in looks it up exactly. */
  email: z
    .string({ error: "Enter a work email, such as name@big-matrix.com." })
    .trim()
    .toLowerCase()
    .min(1, "Enter a work email, such as name@big-matrix.com.")
    .max(320, "Keep the email to 320 characters or fewer.")
    .email("Enter a work email, such as name@big-matrix.com.")
    .optional(),
  name: z.string().optional(),
  phone: z.string().optional(),
  title: z.string().optional(),
  avatarFileId: z.string().min(1).max(100).nullable().optional(),
});

export const offboardBody = z.object({
  cards: z.array(z.object({ cardId: id, assignTo: id.nullable() })).max(100, "Hand over up to 100 cards at a time, then open the sheet again for the rest.").optional(),
  leads: z
    .array(z.object({ projectId: id, role: z.enum(["lead", "overseer"]), replaceWith: id.nullable() }))
    .max(6, "Hand over up to 6 projects at a time, then open the sheet again for the rest.")
    .optional(),
  meetings: z
    .array(
      z.discriminatedUnion("action", [
        z.object({ meetingId: id, action: z.literal("handover"), to: id }),
        z.object({ meetingId: id, action: z.literal("cancel") }),
      ]),
    )
    .max(10, "Handle up to 10 meetings at a time, then open the sheet again for the rest.")
    .optional(),
  requests: z
    .array(
      z.object({
        kind: z.enum(["expense", "leave"]),
        id,
        action: z.enum(["approve", "reject", "cancel", "skip"]),
        note: z.string().max(500, "Keep the note under 500 characters.").optional(),
      }),
    )
    .max(30, "Handle up to 30 requests at a time, then open the sheet again for the rest.")
    .optional(),
  fundCalls: z.array(z.object({ id, ownerId: id.nullable() })).max(20, "Hand over up to 20 funding calls at a time, then open the sheet again for the rest.").optional(),
  deactivateOn: day.nullable().optional(),
});
