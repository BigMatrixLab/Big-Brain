"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, CircleAlert, CircleCheck, RotateCcw, Settings } from "lucide-react";
import type { Notification } from "@big-brain/types";
import { formatRelative } from "@big-brain/shared";
import { Button, EmptyState, LoadingRegion, SegmentedControl, SkeletonItem, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { groupByDay, splitActor } from "./lib/notification-groups";
import { NOTIFICATION_KINDS, kindToneStyle } from "./notification-kinds";
import { useShell } from "./shell-context";
import { Sheet } from "./sheet";

type Filter = "all" | "unread";

/** Right-side sheet with recent notifications. Opened from the bell. */
export function NotificationPanel() {
  const { overlay, close } = useShell();
  return (
    <Sheet
      open={overlay === "notifications"}
      onClose={close}
      title="Notifications"
      side="right"
      headerActions={
        <Link
          href={routes.settings("notifications")}
          onClick={close}
          className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm"
          aria-label="Notification settings"
          title="Notification settings"
        >
          <Settings className="bb-ico" aria-hidden />
        </Link>
      }
      footer={
        <Link className="bb-link" href={routes.notifications} onClick={close}>
          View all notifications
        </Link>
      }
    >
      <NotificationPanelBody />
    </Sheet>
  );
}

function NotificationPanelBody() {
  const { close, refreshUnread, setUnreadNotifications } = useShell();
  const { toast } = useToast();
  const [filter, setFilter] = useState<Filter>("all");
  const list = useResource(() => api.notifications.list({ unreadOnly: filter === "unread" }), [filter]);
  const unreadCount = list.status === "ready" ? list.data.filter((n) => n.readAt === null).length : 0;

  const markAllRead = async () => {
    if (list.status !== "ready") return;
    const before = list.data;
    const now = new Date().toISOString();
    list.setData((items) => (filter === "unread" ? [] : items.map((n) => (n.readAt ? n : { ...n, readAt: now }))));
    setUnreadNotifications(0);
    try {
      await api.notifications.markAllRead();
      refreshUnread();
    } catch {
      list.setData(before);
      refreshUnread();
      toast({ tone: "danger", title: "Could not mark notifications read", description: "Check your connection and try again." });
    }
  };

  const openItem = (item: Notification) => {
    if (item.readAt === null) {
      api.notifications
        .markRead([item.id])
        .then(refreshUnread)
        .catch(() => undefined);
    }
    close();
  };

  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-surface px-4 pt-3 pb-2">
        <SegmentedControl<Filter>
          label="Show"
          value={filter}
          onValueChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "unread", label: "Unread" },
          ]}
        />
        <Button variant="ghost" size="sm" icon={CheckCheck} onClick={markAllRead} disabled={unreadCount === 0}>
          Mark all read
        </Button>
      </div>

      <div className="px-2 pb-2">
        {list.status === "loading" ? (
          <LoadingRegion label="Loading notifications" className="flex flex-col gap-5 px-3 py-3">
            {[0, 1, 2, 3, 4].map((i) => (
              <SkeletonItem key={i} leading="avatar" />
            ))}
          </LoadingRegion>
        ) : list.status === "error" ? (
          <div role="alert">
            <EmptyState
              className="bb-empty--danger"
              icon={CircleAlert}
              title="Could not load notifications"
              action={
                <Button icon={RotateCcw} onClick={list.reload}>
                  Retry
                </Button>
              }
            >
              {list.error.message}
            </EmptyState>
          </div>
        ) : list.data.length === 0 ? (
          filter === "unread" ? (
            <EmptyState icon={CircleCheck} tone="success" title="You are all caught up">
              No unread notifications. New mentions, cards and approvals show up here.
            </EmptyState>
          ) : (
            <EmptyState icon={Bell} title="No notifications yet">
              Mentions, cards assigned to you and approvals will show up here.
            </EmptyState>
          )
        ) : (
          <NotificationList items={list.data} onOpen={openItem} />
        )}
      </div>

    </div>
  );
}

function NotificationList({ items, onOpen }: { items: Notification[]; onOpen: (item: Notification) => void }) {
  const now = Date.now();
  return (
    <div className="flex flex-col">
      {groupByDay(items, now).map((group) => (
        <section key={group.key} aria-label={group.label}>
          <h3 className="bb-label bb-notif__group m-0">{group.label}</h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {group.items.map((item) => (
              <li key={item.id}>
                <NotificationRow item={item} now={now} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function NotificationRow({ item, now, onOpen }: { item: Notification; now: number; onOpen: (item: Notification) => void }) {
  const meta = NOTIFICATION_KINDS[item.kind];
  const Icon = meta.icon;
  const unread = item.readAt === null;
  const { actor, rest } = splitActor(item.title, item.actor?.name);
  const content = (
    <>
      <span className="bb-icon-tile bb-icon-tile--round" style={kindToneStyle(item.kind)} aria-hidden>
        <Icon className="bb-ico" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="bb-notif__text">
          {unread ? <span className="bb-sr">Unread: </span> : null}
          {actor ? <b>{actor}</b> : null}
          {rest}
        </span>
        {item.body ? <span className="bb-notif__time line-clamp-1 text-text-muted">{item.body}</span> : null}
        <span className="bb-notif__time">
          <time dateTime={item.createdAt}>{formatRelative(item.createdAt, now)}</time>
          <span aria-hidden> · </span>
          {meta.word}
        </span>
      </span>
    </>
  );
  const className = `bb-notif ${unread ? "is-unread" : ""} text-text no-underline focus-visible:shadow-focus`;
  if (!item.link) return <div className={className}>{content}</div>;
  return (
    <Link href={item.link} className={className} onClick={() => onOpen(item)}>
      {content}
    </Link>
  );
}
