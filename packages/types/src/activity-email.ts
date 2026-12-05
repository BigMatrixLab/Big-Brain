// Superadmin activity email settings (feature-plan.md, Notifications; docs/07-api, "Activity email").
// Event keys and labels live in @big-brain/shared (ACTIVITY_EVENTS); here they are plain strings.

export type ActivityEmailModeValue = "instant" | "hourly" | "daily" | "off";

/** Today's email use (Dhaka day) against Brevo's free 300. */
export interface EmailBudget {
  sentToday: number;
  /** 300. */
  limit: number;
  /** 250: from here Instant events go into the hourly digest until midnight Dhaka. */
  cutoff: number;
  /** true once `sentToday` reached `cutoff`; Superadmins see a banner. */
  instantPaused: boolean;
}

/** GET /v1/me/activity-email (Superadmin). Every event in the catalog, with its mode. */
export interface ActivityEmailSettings {
  events: Array<{ event: string; mode: ActivityEmailModeValue }>;
  budget: EmailBudget;
}

/** PUT /v1/me/activity-email body: only the events to change. */
export interface UpdateActivityEmailBody {
  changes: Array<{ event: string; mode: ActivityEmailModeValue }>;
}
