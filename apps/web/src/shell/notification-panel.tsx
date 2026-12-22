"use client";

import { useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, ChevronRight, CircleAlert, CircleCheck, RotateCcw, Settings } from "lucide-react";
import type { Notification } from "@big-brain/types";
import { timeParts } from "@big-brain/shared";
import { Button, EmptyState, LoadingRegion, SegmentedControl, SkeletonItem, cx, useToast } from "@big-brain/ui";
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
        // The Home Notifications card's foot link: full width with an arrow (FUI), a text link in Standard.
        <Link className="bb-list__footlink bb-link standard:type-ui" href={routes.notifications} onClick={close}>
          View all notifications
          <ChevronRight className="bb-ico" aria-hidden />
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
      <div className="bb-sheet__sticky sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-2">
        {/* The top bar's tabs (cut corners in FUI). */}
        <SegmentedControl<Filter>
          look="tabs"
          optionClassName="h-8 fui:h-7"
          label="Show"
          value={filter}
          onValueChange={setFilter}
          options={[
            { value: "all", label: "All" },
            { value: "unread", label: "Unread" },
          ]}
        />
        <Button variant="secondary" size="sm" icon={CheckCheck} onClick={markAllRead} disabled={unreadCount === 0}>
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
          <EmptyState
            alert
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

/** Day groups like Home's Meetings card: an info bar with the day and a count, then list rows. */
function NotificationList({ items, onOpen }: { items: Notification[]; onOpen: (item: Notification) => void }) {
  const now = Date.now();
  return (
    <div className="flex flex-col">
      {groupByDay(items, now).map((group) => (
        <section key={group.key} aria-label={group.label} className="min-w-0">
          <h3 className="bb-label bb-row-group m-0 mb-1">
            {group.label}
            <span className="bb-row-group__count standard:hidden" aria-hidden>
              {String(group.items.length).padStart(2, "0")}
            </span>
          </h3>
          <ul className="m-0 flex list-none flex-col p-0">
            {group.items.map((item) => (
              <li key={item.id}>
                <NotificationRow item={item} onOpen={onOpen} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const ROW =
  "bb-listrow bb-listrow--meeting flex min-h-11 items-start gap-3 text-text no-underline focus-visible:shadow-focus focus-visible:outline-none standard:rounded-control standard:px-3 standard:py-2.5 standard:hover:bg-surface-raised";

/** A row like a meeting: the time on the left, the text, then the kind and details. Unread rows get the green bar. */
function NotificationRow({ item, onOpen }: { item: Notification; onOpen: (item: Notification) => void }) {
  const meta = NOTIFICATION_KINDS[item.kind];
  const Icon = meta.icon;
  const unread = item.readAt === null;
  const { actor, rest } = splitActor(item.title, item.actor?.name);
  const time = timeParts(item.createdAt);
  const content = (
    <>
      <span className="bb-row__time bb-mono w-16 shrink-0 tabular-nums fui:w-[76px] standard:type-meta standard:pt-0.5 standard:text-text-muted">
        <time dateTime={item.createdAt}>
          {time.clock}
          <small> {time.period}</small>
          <small className="block">{time.zone}</small>
        </time>
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="bb-row__title type-ui line-clamp-2">
          {unread ? <span className="bb-sr">Unread: </span> : null}
          {actor ? <span className="font-semibold">{actor}</span> : null}
          {rest}
        </span>
        <span className="bb-row__meta bb-muted type-meta flex min-w-0 items-center gap-1">
          <Icon className="bb-ico size-3.5 shrink-0" style={{ ...kindToneStyle(item.kind), color: "var(--tone)" }} aria-hidden />
          <span className="truncate">
            {meta.word}
            {item.body ? `, ${item.body}` : ""}
          </span>
        </span>
      </span>
    </>
  );
  const className = cx(ROW, unread && "is-done");
  if (!item.link) return <div className={className}>{content}</div>;
  return (
    <Link href={item.link} className={className} onClick={() => onOpen(item)}>
      {content}
    </Link>
  );
}