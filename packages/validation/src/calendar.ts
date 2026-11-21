import { z } from "zod";

// Validation schemas for calendar sync (PATCH /v1/me/calendar).

export const calendarSettingsBody = z
  .object({
    meetings: z.boolean().optional(),
    cardDeadlines: z.boolean().optional(),
    logbook: z.boolean().optional(),
    ledProjects: z.boolean().optional(),
  });
export type CalendarSettingsBody = z.infer<typeof calendarSettingsBody>;

/** The feed path segment: "<secret>.ics". The secret is 43 base64url characters. */
export const calendarFeedFile = z.string().regex(/^[A-Za-z0-9_-]{32,64}\.ics$/, "Use the calendar link exactly as Big Brain gave it.");

/** Google's answer on the OAuth callback. */
export const googleCallbackQuery = z.object({
  code: z.string().min(1).max(2048).optional(),
  state: z.string().min(1).max(200).optional(),
  error: z.string().max(200).optional(),
});
