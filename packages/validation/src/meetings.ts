import { z } from "zod";
// Not imported from ./index: index re-exports this file, so a cycle would leave these undefined.
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-20.");
const isoInstant = z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Use a valid date and time.");
const entityId = z.enum(["solutions", "lab"]);
const idString = z.string().min(1).max(100);

// Validation schemas for the meetings module. Business rules (permissions, times in the past,
// invitees in the project) are checked by the API; these check the shape.

export const meetingKindSchema = z.enum(["online", "in-person"]);
export const meetingScopeSchema = z.enum(["this", "following"]);

export const meetingRecurrenceSchema = z.object({
  frequency: z.enum(["daily", "weekly", "monthly"], "Choose how often it repeats."),
  interval: z.number().int("Repeat every 1 to 52 days, weeks or months.").min(1, "Repeat every 1 to 52 days, weeks or months.").max(52, "Repeat every 1 to 52 days, weeks or months."),
  until: dayKey.nullable(),
  count: z.number().int("Repeat 2 to 200 times.").min(2, "Repeat 2 to 200 times.").max(200, "Repeat 2 to 200 times.").nullable(),
});

const meetingFields = {
  title: z.string().max(200, "Keep the title under 120 characters."),
  start: isoInstant,
  end: isoInstant,
  kind: meetingKindSchema,
  place: z.string().max(300, "Keep the place under 300 characters.").nullish(),
  link: z.string().max(2000, "Keep the link under 2,000 characters.").nullish(),
  projectId: idString.nullish(),
  inviteeIds: z.array(idString).max(200, "Invite at most 200 people."),
  agenda: z.string().max(8000, "Keep the agenda under 4,000 characters.").nullish(),
  entityId: entityId.nullish(),
  postToChannel: z.boolean().nullish(),
  recurrence: meetingRecurrenceSchema.nullish(),
};

export const meetingInputSchema = z.object(meetingFields);
export const meetingPatchSchema = z.object(meetingFields).partial();

export const meetingListQuerySchema = z.object({
  range: z.enum(["upcoming", "past", "week"]).optional(),
  from: isoInstant.optional(),
  to: isoInstant.optional(),
  entity: z.enum(["all", "solutions", "lab"]).optional(),
  show: z.enum(["mine", "all"]).optional(),
});

export const meetingScopeQuerySchema = z.object({ scope: meetingScopeSchema.optional() });

export const meetingCancelSchema = z.object({
  reason: z.string().max(2000, "Keep the reason under 500 characters.").nullish(),
  scope: meetingScopeSchema.optional(),
});

export const meetingNotesSchema = z.object({ text: z.string().max(100_000, "Keep the notes under 20,000 characters.") });

export const meetingActionItemInputSchema = z.object({
  text: z.string().max(2000, "Keep it under 300 characters."),
  assigneeId: idString.nullish(),
  dueDate: dayKey.nullish(),
});

export const meetingActionItemPatchSchema = z.object({
  text: z.string().max(2000, "Keep it under 300 characters.").optional(),
  assigneeId: idString.nullish(),
  dueDate: dayKey.nullish(),
  done: z.boolean().optional(),
});

export const meetingAttendanceSchema = z.object({ attendedIds: z.array(idString).max(500) });

export const meetingBusySchema = z.object({
  personIds: z.array(idString).max(200),
  start: isoInstant,
  end: isoInstant,
  excludeMeetingId: idString.optional(),
});

export type MeetingInputBody = z.infer<typeof meetingInputSchema>;
export type MeetingPatchBody = z.infer<typeof meetingPatchSchema>;
export type MeetingActionItemInputBody = z.infer<typeof meetingActionItemInputSchema>;
export type MeetingActionItemPatchBody = z.infer<typeof meetingActionItemPatchSchema>;

/** Body of POST /meetings/:id/action-items/:itemId/card. Without a lane the card goes to the board's first lane. */
export const meetingActionItemCardSchema = z.object({ listId: idString.optional() });
export type MeetingActionItemCardBody = z.infer<typeof meetingActionItemCardSchema>;

/** The poster is one HTML page of at most 400,000 characters (a few pictures inline as data URIs fit). */
export const POSTER_HTML_LIMIT = 400_000;
export const meetingPosterSchema = z.object({
  html: z
    .string()
    .min(20, "The poster file looks empty. Choose the HTML file the AI made.")
    .max(POSTER_HTML_LIMIT, "Keep the poster under 400 KB. Use smaller pictures or fewer of them."),
});
