import type { PersonRef } from "./core";

// Types for the audit log (docs/09-security/README.md, "Audit log"). Append-only.

/** Every audited action. Grouped by the area it belongs to. */
export type AuditAction =
  // People and accounts
  | "person.invited"
  | "person.invite_resent"
  | "person.invite_revoked"
  | "person.role_changed"
  | "person.level_changed"
  | "person.entities_changed"
  | "person.password_reset"
  | "person.two_factor_reset"
  | "person.passkeys_removed"
  | "person.deactivated"
  | "person.reactivated"
  | "person.deleted"
  | "person.profile_edited"
  | "person.email_changed"
  | "person.offboarded"
  | "person.deactivation_scheduled"
  | "person.deactivation_cancelled"
  // Sessions
  | "session.revoked"
  | "session.revoked_all"
  // Roles
  | "role.created"
  | "role.updated"
  // Own account security
  | "account.password_changed"
  | "account.passkey_added"
  | "account.passkey_removed"
  | "account.recovery_codes_regenerated"
  // Finance
  | "finance.fund_created"
  | "finance.fund_edited"
  | "finance.opportunity_approved"
  | "finance.fund_tracker_access_changed"
  | "finance.transaction_created"
  | "finance.transaction_edited"
  | "finance.transaction_voided"
  | "finance.month_closed"
  | "finance.month_reopened"
  | "finance.expense_decided"
  | "finance.record_viewed"
  // Leave
  | "leave.approved"
  | "leave.declined"
  | "leave.cancelled"
  | "leave.recorded"
  | "leave.adjusted"
  | "leave.type_changed"
  | "leave.holiday_changed"
  | "leave.eligibility_changed"
  | "leave.attachment_viewed"
  // Documents
  | "document.issued"
  | "document.requested"
  | "document.request_declined"
  | "document.request_withdrawn"
  | "document.revised"
  | "document.revoked"
  | "document.viewed"
  | "document.deletion_requested"
  | "document.deleted"
  | "document.deletion_declined"
  | "document.deletion_withdrawn"
  | "document.explorer_shared"
  | "document.explorer_viewed"
  | "document.organised"
  | "storage.exported"
  // Other
  | "chat.exported"
  | "chat.channel_archived"
  | "chat.channel_restored"
  | "chat.channel_deleted"
  | "chat.group_created"
  | "chat.group_changed"
  | "chat.group_deleted"
  | "chat.category_created"
  | "chat.category_renamed"
  | "chat.category_deleted"
  | "clip.deleted"
  | "voice.room_created"
  | "voice.room_updated"
  | "voice.room_access_changed"
  | "voice.room_deleted"
  | "voice.stage_changed"
  | "voice.person_muted"
  | "voice.person_moved"
  | "voice.person_disconnected"
  | "voice.share_stopped"
  | "guest_meeting.created"
  | "guest_meeting.ended"
  | "guest_meeting.deleted"
  | "guest_meeting.guest_decided"
  | "guest_meeting.controls_changed"
  | "guest_meeting.updated"
  | "project.file_deleted"
  | "project.folder_deleted"
  | "project.note_deleted"
  | "project.note_changed"
  | "git_organizer.access_changed"
  | "trash.restored"
  | "audit.exported";

/** The area an action belongs to, for the action filter. */
export type AuditCategory = "people" | "sessions" | "roles" | "security" | "finance" | "leave" | "documents" | "other";

export type AuditTargetType = "person" | "role" | "session" | "fund" | "expense" | "month" | "leave" | "document" | "conversation" | "user_group" | "voice_room" | "guest_meeting" | "clip" | "fund_tracker" | "git_organizer" | "project_file" | "project_folder" | "project_note" | "trash" | "audit";

export interface AuditTarget {
  type: AuditTargetType;
  id: string;
  /** Readable name at the time of the action: "Farhan Mahmud", "Lab general fund". */
  label: string;
}

export interface AuditEntry {
  id: string;
  /** UTC ISO timestamp. */
  at: string;
  actor: PersonRef;
  action: AuditAction;
  target: AuditTarget;
  /** One plain sentence: "Member to Admin", "Temporary password emailed". Never secrets or amounts of salary. */
  details: string;
  ip: string;
  /** "Chrome on Windows". */
  device: string;
}

/** Filters for the audit log. Empty fields are ignored. */
export interface AuditQuery {
  actorId?: string;
  action?: AuditAction;
  /** Dhaka calendar days, "YYYY-MM-DD", inclusive. */
  from?: string;
  to?: string;
  /** Matches actor, target and details. */
  q?: string;
  /** Entries where this person is the actor or the target. */
  personId?: string;
  /** From the previous page's `nextCursor`. */
  cursor?: string;
  /** Page size, 1 to 100. Default 25. */
  limit?: number;
}
