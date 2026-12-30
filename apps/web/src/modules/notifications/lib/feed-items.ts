import type { Notification, NotificationFilter, NotificationKind } from "@big-brain/types";

/** The kinds NotificationFeed (packages/ui) draws an icon and tint for. */
export type FeedKind =
  | "mention"
  | "message"
  | "comment"
  | "card"
  | "approval"
  | "payment"
  | "deadline"
  | "log-book"
  | "meeting"
  | "document"
  | "system";

/** The API's notification kinds mapped onto the feed's icon set. */
export const FEED_KIND: Record<NotificationKind, FeedKind> = {
  card_assigned: "card",
  card_due: "deadline",
  relief_requested: "card",
  relief_answered: "card",
  mention: "mention",
  comment: "comment",
  direct_message: "message",
  thread_reply: "message",
  channel_message: "message",
  urgent_message: "message",
  chat_reminder: "message",
  meeting_invite: "meeting",
  meeting_changed: "meeting",
  meeting_soon: "meeting",
  meeting_started: "meeting",
  logbook_missing: "log-book",
  expense_submitted: "approval",
  expense_approved: "approval",
  expense_rejected: "approval",
  expense_paid: "payment",
  fund_deadline: "deadline",
  fund_call_assigned: "system",
  leave_requested: "approval",
  leave_decided: "approval",
  leave_cancelled: "approval",
  document_issued: "document",
  document_requested: "approval",
  document_request_declined: "document",
  document_expiring: "deadline",
  storage_warning: "system",
  document_deletion_requested: "document",
  document_deletion_decided: "document",
  explorer_shared: "document",
  role_changed: "system",
  password_reset_requested: "system",
  two_factor_reminder: "system",
};

export interface FeedSentence {
  actor?: { id: string; name: string };
  /** The sentence after the actor, or all of it when there is none. */
  text: string;
}

/**
 * Splits "Nadia Karim mentioned you in #lab-general" into the actor, shown in
 * bold, and the rest, so the feed can write "**Nadia Karim** mentioned you ...".
 */
export function feedSentence(item: Pick<Notification, "title" | "actor">): FeedSentence {
  const actor = item.actor;
  if (actor && item.title.startsWith(`${actor.name} `)) {
    return { actor: { id: actor.id, name: actor.name }, text: item.title.slice(actor.name.length + 1) };
  }
  return { text: item.title };
}

export interface FilterOption {
  id: NotificationFilter;
  label: string;
}

/** Filters on the Notifications page, in order. The CEO has no Log Book, so no Log Book filter. */
export function filterOptions(logBookExempt: boolean): FilterOption[] {
  const options: FilterOption[] = [
    { id: "all", label: "All" },
    { id: "unread", label: "Unread" },
    { id: "mentions", label: "Mentions" },
    { id: "approvals", label: "Approvals" },
    { id: "logbook", label: "Log Book" },
  ];
  return logBookExempt ? options.filter((o) => o.id !== "logbook") : options;
}

/** Reads `?filter=` from the URL, falling back to All for anything unknown or not offered. */
export function parseFilter(raw: string | null, logBookExempt = false): NotificationFilter {
  const match = filterOptions(logBookExempt).find((o) => o.id === raw);
  return match ? match.id : "all";
}

/** Notifications still unread, for Undo after Mark all read. */
export function unreadIds(items: readonly Pick<Notification, "id" | "readAt">[]): string[] {
  return items.filter((n) => n.readAt === null).map((n) => n.id);
}
