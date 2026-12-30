import type { PersonRef } from "./core";

/**
 * What a notification is about. Matches the events in the Notifications table
 * of docs/01-product/feature-plan.md that show in the in-app centre.
 */
export type NotificationKind =
  | "card_assigned"
  | "card_due"
  | "relief_requested"
  | "relief_answered"
  | "mention"
  | "comment"
  | "direct_message"
  | "thread_reply"
  | "channel_message"
  | "urgent_message"
  | "chat_reminder"
  | "meeting_invite"
  | "meeting_changed"
  | "meeting_soon"
  | "meeting_started"
  | "logbook_missing"
  | "expense_submitted"
  | "expense_approved"
  | "expense_rejected"
  | "expense_paid"
  | "fund_deadline"
  | "fund_call_assigned"
  | "leave_requested"
  | "leave_decided"
  | "leave_cancelled"
  | "document_issued"
  | "document_requested"
  | "document_request_declined"
  | "document_expiring"
  | "storage_warning"
  | "document_deletion_requested"
  | "document_deletion_decided"
  | "explorer_shared"
  | "role_changed"
  | "password_reset_requested"
  | "two_factor_reminder";

/**
 * One entry in a person's notification centre. Named after the product term;
 * it shadows the browser's `Notification` type in files that import it.
 */
export interface Notification {
  id: string;
  kind: NotificationKind;
  /** The event as one sentence, actor first: "Nadia Karim mentioned you in #lab-general". */
  title: string;
  /** Optional second line, such as a quote from the message. */
  body?: string;
  /** App path that opens the item, such as "/chat/?c=lab-general". Null when there is nothing to open. */
  link: string | null;
  /** Who caused it. Missing for system events (Log Book reminder, meeting starting). */
  actor?: PersonRef;
  /** UTC ISO timestamp. */
  createdAt: string;
  /** UTC ISO timestamp, or null while unread. */
  readAt: string | null;
}

/** An unread notification about a card or a chat channel, for the number on a project. */
export type ProjectNotice = Pick<Notification, "id" | "kind" | "title" | "createdAt"> & { link: string };

export interface NotificationListQuery {
  /** Only unread notifications. */
  unreadOnly?: boolean;
}

/**
 * Filters on the Notifications page. Mentions: @mentions. Approvals: expense
 * requests sent for approval and their outcomes. Log Book: missing-week reminders.
 */
export type NotificationFilter = "all" | "unread" | "mentions" | "approvals" | "logbook";

export interface NotificationPageQuery {
  filter?: NotificationFilter;
  /** From the previous page's `nextCursor`. */
  cursor?: string | null;
  /** Default 20, at most 100. */
  limit?: number;
}
