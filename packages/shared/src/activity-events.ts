/*
 * Superadmin activity email (feature-plan.md, Notifications, "Superadmin activity email").
 * The catalog of events, grouped as in the plan's table. Shared by apps/api (recording and
 * emails), apps/worker (digests) and apps/web (Settings > Notifications).
 */

export const ACTIVITY_GROUPS = [
  { id: "people", label: "People and access" },
  { id: "projects", label: "Projects" },
  { id: "meetings", label: "Meetings" },
  { id: "logbook", label: "Log Book" },
  { id: "leave", label: "Leave" },
  { id: "finance", label: "Finance" },
  { id: "fund_tracker", label: "Fund tracker" },
  { id: "documents", label: "Documents" },
  { id: "chat", label: "Chat" },
  { id: "system", label: "System" },
] as const;

export type ActivityGroup = (typeof ACTIVITY_GROUPS)[number]["id"];

export const ACTIVITY_EVENTS = {
  "people.invite_sent": { group: "people", label: "Invite sent" },
  "people.invite_accepted": { group: "people", label: "Invite accepted" },
  "people.role_changed": { group: "people", label: "Role or level changed" },
  "people.account_deactivated": { group: "people", label: "Account deactivated" },
  "people.offboarding_started": { group: "people", label: "Offboarding started" },
  "people.offboarding_finished": { group: "people", label: "Offboarding finished" },
  "people.password_reset_requested": { group: "people", label: "Password reset requested" },
  "people.two_factor_reset": { group: "people", label: "2FA reset" },
  "projects.project_created": { group: "projects", label: "Project created" },
  "projects.project_archived": { group: "projects", label: "Project archived" },
  "projects.member_added": { group: "projects", label: "Person added to a project" },
  "projects.member_removed": { group: "projects", label: "Person removed from a project" },
  "projects.card_created": { group: "projects", label: "Card created" },
  "projects.card_assigned": { group: "projects", label: "Card assigned" },
  "projects.card_done": { group: "projects", label: "Card moved to done" },
  "projects.card_comment": { group: "projects", label: "Card comment" },
  "projects.card_overdue": { group: "projects", label: "Card overdue" },
  "projects.card_file_attached": { group: "projects", label: "File attached to a card" },
  "meetings.scheduled": { group: "meetings", label: "Meeting scheduled" },
  "meetings.changed": { group: "meetings", label: "Meeting changed" },
  "meetings.cancelled": { group: "meetings", label: "Meeting cancelled" },
  "meetings.action_item_to_card": { group: "meetings", label: "Action item turned into a card" },
  "logbook.entry_submitted": { group: "logbook", label: "Entry submitted" },
  "logbook.entry_edited": { group: "logbook", label: "Entry edited after submitting" },
  "logbook.entry_late": { group: "logbook", label: "Entry late" },
  "logbook.friday_missing": { group: "logbook", label: "Friday list of missing entries" },
  "leave.requested": { group: "leave", label: "Leave requested" },
  "leave.approved": { group: "leave", label: "Leave approved" },
  "leave.declined": { group: "leave", label: "Leave declined" },
  "leave.cancelled": { group: "leave", label: "Leave cancelled" },
  "leave.recorded": { group: "leave", label: "Leave recorded by a Superadmin" },
  "finance.expense_submitted": { group: "finance", label: "Expense submitted" },
  "finance.expense_approved": { group: "finance", label: "Expense approved" },
  "finance.expense_rejected": { group: "finance", label: "Expense rejected" },
  "finance.expense_paid": { group: "finance", label: "Expense paid" },
  "finance.transaction_recorded": { group: "finance", label: "Transaction recorded" },
  "finance.transaction_edited": { group: "finance", label: "Transaction edited" },
  "finance.month_closed": { group: "finance", label: "Month closed" },
  "finance.month_reopened": { group: "finance", label: "Month reopened" },
  "finance.budget_head_changed": { group: "finance", label: "Budget head changed" },
  "finance.salary_paid": { group: "finance", label: "Salary paid" },
  "fund_tracker.opportunity_added": { group: "fund_tracker", label: "Opportunity added" },
  "fund_tracker.stage_changed": { group: "fund_tracker", label: "Stage changed" },
  "fund_tracker.person_assigned": { group: "fund_tracker", label: "Person assigned" },
  "fund_tracker.deadline_soon": { group: "fund_tracker", label: "Deadline in 7 days" },
  "fund_tracker.application_submitted": { group: "fund_tracker", label: "Application submitted" },
  "fund_tracker.fund_opened": { group: "fund_tracker", label: "Fund opened" },
  "documents.issued": { group: "documents", label: "Document issued or revised" },
  "documents.person_file_uploaded": { group: "documents", label: "File uploaded to a person's folder" },
  "documents.library_added": { group: "documents", label: "Library document added" },
  "documents.library_version": { group: "documents", label: "New version" },
  "documents.library_archived": { group: "documents", label: "Library document archived" },
  "documents.library_expiring": { group: "documents", label: "Expiring in 30 days" },
  "chat.channel_created": { group: "chat", label: "Channel created" },
  "chat.channel_archived": { group: "chat", label: "Channel archived" },
  "system.storage_warning": { group: "system", label: "Storage past 8 GB" },
  "system.file_export": { group: "system", label: "File export run" },
  "system.job_failed": { group: "system", label: "A scheduled job failed" },
} as const satisfies Record<string, { group: ActivityGroup; label: string }>;

export type ActivityEvent = keyof typeof ACTIVITY_EVENTS;

export const ACTIVITY_EVENT_KEYS = Object.keys(ACTIVITY_EVENTS) as ActivityEvent[];

/** Per Superadmin and event. Every event starts at "instant". */
export type ActivityEmailMode = "instant" | "hourly" | "daily" | "off";
export const ACTIVITY_EMAIL_MODES: readonly ActivityEmailMode[] = ["instant", "hourly", "daily", "off"];
export const DEFAULT_ACTIVITY_EMAIL_MODE: ActivityEmailMode = "instant";

/** Brevo's free plan: 300 emails a day for the whole app. From 250, Instant becomes hourly until midnight Dhaka. */
export const DAILY_EMAIL_LIMIT = 300;
export const INSTANT_EMAIL_CUTOFF = 250;
/** Daily digest hour, Dhaka. */
export const DAILY_DIGEST_HOUR_DHAKA = 18;

export function isActivityEvent(value: string): value is ActivityEvent {
  return Object.prototype.hasOwnProperty.call(ACTIVITY_EVENTS, value);
}
