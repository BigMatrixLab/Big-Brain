import { z } from "zod";

// Superadmin activity email settings (docs/07-api/README.md, "Activity email").
// Event keys are checked against ACTIVITY_EVENTS (@big-brain/shared) by the API.

export const activityEmailMode = z.enum(["instant", "hourly", "daily", "off"]);

/** PUT /v1/me/activity-email */
export const updateActivityEmailBody = z.object({
  changes: z
    .array(z.object({ event: z.string().min(1).max(80), mode: activityEmailMode }))
    .min(1, "Change at least one event.")
    .max(100, "Change up to 100 events at a time."),
});
