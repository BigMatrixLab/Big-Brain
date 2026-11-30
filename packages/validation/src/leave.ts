import { z } from "zod";

// Validation for Leave. Local primitives, as in ./fund-tracker (no import from ./index).
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-11-20.");
const idString = z.string().min(1).max(100);
const entityId = z.enum(["solutions", "lab"]);

export const leavePart = z.enum(["full", "am", "pm"], { error: "Pick Full day, Morning or Afternoon." });
export const leaveStatus = z.enum(["pending", "approved", "declined", "withdrawn", "cancelled"]);

const requestShape = {
  typeId: idString,
  start: dayKey,
  end: dayKey,
  part: leavePart.default("full"),
  reason: z.string().trim().min(3, "Say why in at least 3 characters.").max(500, "Keep the reason under 500 characters."),
  attachmentFileId: idString.nullish(),
  coverUserId: idString.nullish(),
};

type RequestLike = { start: string; end: string; part: string };

/** The last day is not before the first, and Morning or Afternoon only on a single day. */
function checkRange(v: RequestLike, ctx: z.RefinementCtx): void {
  if (v.end < v.start) ctx.addIssue({ code: "custom", path: ["end"], message: "The last day must be on or after the first day." });
  else if (v.part !== "full" && v.start !== v.end) ctx.addIssue({ code: "custom", path: ["part"], message: "Morning and Afternoon are for a single day. Pick Full day." });
}

/** POST /v1/leave/requests */
export const leaveRequestInput = z.object(requestShape).superRefine(checkRange);

/** POST /v1/leave/records (Superadmin, for someone else). */
export const leaveRecordInput = z.object({ ...requestShape, userId: idString }).superRefine(checkRange);

/** POST /v1/leave/requests/:id/approve and /cancel. A note is optional. */
export const leaveNoteInput = z.object({ note: z.string().trim().max(300, "Keep the note under 300 characters.").nullish() });

/** POST /v1/leave/requests/:id/decline. */
export const leaveDeclineInput = z.object({
  note: z.string().trim().min(3, "Say why in at least 3 characters.").max(300, "Keep the reason under 300 characters."),
});

/** GET /v1/leave/me */
export const leaveMeQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });

/** GET /v1/leave/calendar. At most 100 days at a time. */
export const leaveCalendarQuery = z
  .object({ from: dayKey, to: dayKey, entity: z.enum(["all", "solutions", "lab"]).optional() })
  .superRefine((v, ctx) => {
    if (v.to < v.from) ctx.addIssue({ code: "custom", path: ["to"], message: "The end date must be on or after the start date." });
    else if (Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`) > 100 * 86_400_000) {
      ctx.addIssue({ code: "custom", path: ["to"], message: "Ask for 100 days or fewer at a time." });
    }
  });

/** GET /v1/leave/preview */
export const leavePreviewQuery = z
  .object({ typeId: idString, start: dayKey, end: dayKey, part: leavePart.default("full") })
  .superRefine(checkRange);

/** GET /v1/leave/requests */
export const leaveRequestsQuery = z.object({ status: z.union([leaveStatus, z.literal("decided")]).optional() });

export const leaveTypeInput = z.object({
  name: z.string().trim().min(2, "Enter a name of at least 2 characters.").max(40, "Keep the name under 40 characters."),
  code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z_]{1,19}$/, "Use 2 to 20 lowercase letters or underscores, like study."),
  yearlyHalfDays: z.number().int("Use whole half days.").min(0, "Days cannot be negative.").max(730).nullable(),
  counts: z.enum(["working_days", "calendar_days"]),
  needsEligibility: z.boolean(),
  requiresNoteOverDays: z.number().int().min(1).max(365).nullable(),
});

/** PATCH /v1/leave/types/:id. The code never changes. */
export const leaveTypeUpdate = z.object({
  name: leaveTypeInput.shape.name.optional(),
  yearlyHalfDays: leaveTypeInput.shape.yearlyHalfDays.optional(),
  counts: leaveTypeInput.shape.counts.optional(),
  needsEligibility: z.boolean().optional(),
  requiresNoteOverDays: leaveTypeInput.shape.requiresNoteOverDays.optional(),
  retired: z.boolean().optional(),
  position: z.number().int().min(0).max(1000).optional(),
});

export const holidayInput = z.object({
  day: dayKey,
  name: z.string().trim().min(2, "Enter the holiday name.").max(80, "Keep the name under 80 characters."),
  entityId: entityId.nullish(),
});

/** GET /v1/leave/holidays */
export const holidaysQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });

export const leaveAdjustmentInput = z.object({
  userId: idString,
  typeId: idString,
  year: z.number().int().min(2000).max(2100),
  halfDays: z
    .number()
    .int("Use whole half days.")
    .min(-730)
    .max(730)
    .refine((n) => n !== 0, "Enter a number of half days other than zero."),
  note: z.string().trim().min(3, "Say why in at least 3 characters.").max(300, "Keep the note under 300 characters."),
});

export const leaveEligibilityInput = z.object({ userId: idString, typeId: idString, eligible: z.boolean() });
