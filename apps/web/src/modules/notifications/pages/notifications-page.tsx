"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { AtSign, Bell, BookOpen, CircleCheck, ReceiptText, RotateCcw } from "lucide-react";
import type { Notification, NotificationFilter, Page } from "@big-brain/types";
import { Alert, Button, EmptyState, NotificationFeed, Tabs, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader } from "@/shell/page-header";
import { useShell } from "@/shell/shell-context";
import { useClientLinkClick } from "@/modules/dashboards/components/client-links";
import { MARK_READ_ACTION, toFeedItem } from "../components/to-feed-item";
import { filterOptions, parseFilter, unreadIds } from "../lib/feed-items";

const FEED_TITLE: Record<NotificationFilter, string> = {
  all: "All notifications",
  unread: "Unread",
  mentions: "Mentions",
  approvals: "Approvals",
  logbook: "Log Book reminders",
};

/** Notifications (HANDOFF.md page 24), for everyone: the full centre with filters. */
export default function NotificationsPage() {
  const { viewer } = useViewer();
  const router = useRouter();
  const params = useSearchParams();
  const filter = parseFilter(params.get("filter"), viewer.logBookExempt);
  const { unread } = useShell();

  const setFilter = (next: string) => {
    const value = parseFilter(next, viewer.logBookExempt);
    router.replace(value === "all" ? routes.notifications : `${routes.notifications}?filter=${value}`, { scroll: false });
  };

  const unreadCount = unread.notifications ?? 0;
  const tabs = filterOptions(viewer.logBookExempt).map((option) =>
    option.id === "unread" && unreadCount > 0
      ? { ...option, count: unreadCount, countLabel: `${unreadCount} unread` }
      : option,
  );

  return (
    <>
      <PageHeader title="Notifications" description="Mentions, cards, meetings and approvals, newest first." />
      <div className="flex flex-col gap-4">
        <Tabs items={tabs} value={filter} onValueChange={setFilter} label="Show notifications">
          <div className="pt-4">
            <NotificationCentre key={filter} filter={filter} />
          </div>
        </Tabs>
      </div>
    </>
  );
}

function NotificationCentre({ filter }: { filter: NotificationFilter }) {
  const router = useRouter();
  const { refreshUnread, setUnreadNotifications } = useShell();
  const { toast } = useToast();
  const onClick = useClientLinkClick();
  const list = useResource<Page<Notification>>(() => api.notifications.page({ filter }), [filter]);
  const [fetchMore, more] = useAction((cursor: string) => api.notifications.page({ filter, cursor }));
  const [now] = useState(() => Date.now());

  const setRead = (ids: readonly string[], readAt: string | null) =>
    list.setData((page) => ({ ...page, items: page.items.map((n) => (ids.includes(n.id) ? { ...n, readAt } : n)) }));

  const markRead = async (id: string) => {
    if (list.status !== "ready" || list.data.items.find((n) => n.id === id)?.readAt !== null) return;
    setRead([id], new Date().toISOString());
    try {
      await api.notifications.markRead([id]);
    } catch {
      setRead([id], null);
      toast({ tone: "danger", title: "Could not mark it read", description: "Check your connection and try again." });
    } finally {
      refreshUnread();
    }
  };

  const markAllRead = async () => {
    if (list.status !== "ready") return;
    const before = list.data.items;
    let changed: string[] = [];
    try {
      // Everything unread, not only what is loaded, so Undo puts all of it back.
      changed = unreadIds(await api.notifications.list({ unreadOnly: true }));
      const at = new Date().toISOString();
      list.setData((page) => ({ ...page, items: page.items.map((n) => (n.readAt ? n : { ...n, readAt: at })) }));
      setUnreadNotifications(0);
      await api.notifications.markAllRead();
    } catch {
      list.setData((page) => ({ ...page, items: before }));
      refreshUnread();
      toast({ tone: "danger", title: "Could not mark notifications read", description: "Check your connection and try again." });
      return;
    }
    refreshUnread();
    if (changed.length === 0) return;
    toast({
      tone: "success",
      title: changed.length === 1 ? "1 notification marked read" : `${changed.length} notifications marked read`,
      onUndo: () => {
        setRead(changed, null);
        api.notifications
          .markUnread(changed)
          .catch(() => toast({ tone: "danger", title: "Could not undo", description: "Mark them unread one by one, or try again." }))
          .finally(refreshUnread);
      },
    });
  };

  const loadMore = async () => {
    if (list.status !== "ready" || !list.data.nextCursor) return;
    const next = await fetchMore(list.data.nextCursor);
    if (!next) return;
    list.setData((page) => {
      const seen = new Set(page.items.map((n) => n.id));
      return { items: [...page.items, ...next.items.filter((n) => !seen.has(n.id))], nextCursor: next.nextCursor, total: next.total };
    });
  };

  if (list.status === "ready" && list.data.items.length === 0) {
    return <EmptyFilter filter={filter} onShowAll={() => router.replace(routes.notifications, { scroll: false })} />;
  }

  const items = list.status === "ready" ? list.data.items.map((n) => toFeedItem(n, { withActions: true })) : [];
  const loaded = list.status === "ready" ? list.data.items.length : 0;
  const total = list.status === "ready" ? list.data.total : undefined;
  const hasMore = list.status === "ready" && list.data.nextCursor !== null;

  return (
    <div className="flex flex-col gap-4" onClick={onClick}>
      <NotificationFeed
        items={items}
        title={FEED_TITLE[filter]}
        headingLevel={2}
        now={now}
        loading={list.status === "loading"}
        error={list.status === "error" ? list.error.message : undefined}
        onRetry={list.reload}
        onOpen={(item) => void markRead(item.id)}
        onAction={(id, action) => (action === MARK_READ_ACTION ? markRead(id) : undefined)}
        onMarkAllRead={markAllRead}
        fit="viewport"
        // The count and Load more sit inside the card, so the card can run down to the window's bottom edge.
        footer={
          list.status === "ready" ? (
            <div className="bb-notifpage__foot flex w-full flex-col gap-3">
              {more.error ? (
                <Alert
                  tone="danger"
                  titleAs="div"
                  urgent
                  title="Could not load more notifications"
                  className="w-full"
                  actions={
                    <Button size="sm" icon={RotateCcw} onClick={loadMore}>
                      Retry
                    </Button>
                  }
                >
                  {more.error.message}
                </Alert>
              ) : null}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="bb-muted type-meta m-0" aria-live="polite">
                  {total !== undefined ? `Showing ${loaded} of ${total}` : `Showing ${loaded}`}
                </p>
                {hasMore && !more.error ? (
                  <Button size="sm" variant="secondary" onClick={loadMore} busy={more.busy} busyLabel="Loading...">
                    Load more notifications
                  </Button>
                ) : null}
              </div>
            </div>
          ) : undefined
        }
      />
    </div>
  );
}

interface EmptyLook {
  icon: LucideIcon;
  title: string;
  text: string;
  success?: boolean;
}

const EMPTY: Record<NotificationFilter, EmptyLook> = {
  all: { icon: Bell, title: "No notifications yet", text: "Mentions, cards assigned to you, meetings and approvals show up here." },
  unread: { icon: CircleCheck, title: "You are all caught up", text: "No unread notifications. New ones show up here first.", success: true },
  mentions: { icon: AtSign, title: "No mentions yet", text: "When someone @mentions you in Chat or a card comment, it shows up here." },
  approvals: { icon: ReceiptText, title: "No expense updates", text: "Expense requests and their approvals, rejections and payments show up here." },
  logbook: { icon: BookOpen, title: "No Log Book reminders", text: "If a week is not logged by Thursday, the Friday reminder shows up here." },
};

function EmptyFilter({ filter, onShowAll }: { filter: NotificationFilter; onShowAll: () => void }) {
  const look = EMPTY[filter];
  const action =
    filter === "all" ? (
      <Link href={routes.settings("notifications")} className="bb-btn bb-btn--secondary">
        Open notification settings
      </Link>
    ) : filter === "mentions" ? (
      <Link href={routes.chat()} className="bb-btn bb-btn--secondary">
        Go to Chat
      </Link>
    ) : filter === "approvals" ? (
      <Link href={routes.expenseRequests} className="bb-btn bb-btn--secondary">
        Go to expense requests
      </Link>
    ) : filter === "logbook" ? (
      <Link href={routes.logBook} className="bb-btn bb-btn--secondary">
        Go to Log Book
      </Link>
    ) : undefined;
  return (
    <EmptyState
      icon={look.icon}
      tone={look.success ? "success" : "accent"}
      title={look.title}
      headingLevel={2}
      panel
      action={action}
      secondaryAction={
        filter === "all" ? undefined : (
          <Button variant="ghost" icon={Bell} onClick={onShowAll}>
            Show all notifications
          </Button>
        )
      }
    >
      {look.text}
    </EmptyState>
  );
}
