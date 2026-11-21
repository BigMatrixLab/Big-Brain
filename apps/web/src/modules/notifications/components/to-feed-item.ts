import { Check } from "lucide-react";
import type { Notification } from "@big-brain/types";
import type { NotificationAction, NotificationItem } from "@big-brain/ui";
import { FEED_KIND, feedSentence } from "../lib/feed-items";

export const MARK_READ_ACTION = "mark-read";

const markRead: NotificationAction = { id: MARK_READ_ACTION, label: "Mark read", icon: Check };

/**
 * A notification from the API as NotificationFeed draws it. With `withActions`,
 * unread items get a Mark read button.
 */
export function toFeedItem(notification: Notification, options: { withActions?: boolean } = {}): NotificationItem {
  const { actor, text } = feedSentence(notification);
  const read = notification.readAt !== null;
  return {
    id: notification.id,
    kind: FEED_KIND[notification.kind],
    actor,
    text,
    createdAt: notification.createdAt,
    read,
    href: notification.link ?? undefined,
    quote: notification.body,
    actions: options.withActions && !read ? [markRead] : undefined,
  };
}
