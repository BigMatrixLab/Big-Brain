"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { AlarmClock, ArrowLeft, Bookmark, Clock, X } from "lucide-react";
import type { ChatSavedMessage } from "@big-brain/types";
import { formatDateTime, formatRelative } from "@big-brain/shared";
import { Button, EmptyState, LoadingRegion, Skeleton, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { PageError } from "@/shell/states";
import { chatHref } from "../lib/chat-view";

/** Everything the viewer saved, newest first. Each row opens the message in its conversation. */
export function SavedMessages({ onBack }: { onBack?: () => void }) {
  const { toast } = useToast();
  const first = useResource(() => api.chat.saved(), []);
  const [more, setMore] = useState<ChatSavedMessage[]>([]);
  const [cursor, setCursor] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());

  const loadMore = useCallback(async () => {
    const next = cursor === undefined && first.status === "ready" ? first.data.nextCursor : cursor;
    if (!next) return;
    setBusy(true);
    try {
      const page = await api.chat.saved(next);
      setMore((m) => [...m, ...page.items]);
      setCursor(page.nextCursor);
    } catch {
      toast({ title: "Could not load more", description: "Try again in a moment.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  }, [cursor, first, toast]);

  const remove = async (id: string) => {
    setGone((g) => new Set(g).add(id));
    try {
      await api.chat.setSaved(id, false);
    } catch {
      setGone((g) => {
        const next = new Set(g);
        next.delete(id);
        return next;
      });
      toast({ title: "Could not remove it", description: "Try again in a moment.", tone: "danger" });
    }
  };

  const reminders = useResource(() => api.chat.reminders(), []);
  const [cancelled, setCancelled] = useState<ReadonlySet<string>>(new Set());
  const cancel = async (id: string) => {
    setCancelled((g) => new Set(g).add(id));
    try {
      await api.chat.cancelReminder(id);
    } catch {
      setCancelled((g) => {
        const next = new Set(g);
        next.delete(id);
        return next;
      });
      toast({ title: "Could not cancel the reminder", description: "Try again in a moment.", tone: "danger" });
    }
  };
  const scheduled = useResource(() => api.chat.scheduled(), []);
  const [unscheduled, setUnscheduled] = useState<ReadonlySet<string>>(new Set());
  const unschedule = async (id: string) => {
    setUnscheduled((g) => new Set(g).add(id));
    try {
      await api.chat.cancelScheduled(id);
    } catch {
      setUnscheduled((g) => {
        const next = new Set(g);
        next.delete(id);
        return next;
      });
      toast({ title: "Could not cancel the scheduled message", description: "Try again in a moment.", tone: "danger" });
    }
  };
  const openScheduled = scheduled.status === "ready" ? scheduled.data.filter((r) => !unscheduled.has(r.id)) : [];
  const scheduledList =
    openScheduled.length > 0 ? (
      <section aria-label="Scheduled messages" className="mb-4">
        <h3 className="type-ui m-0 mb-2 inline-flex items-center gap-2 text-text">
          <Clock className="bb-ico" aria-hidden />
          Scheduled
        </h3>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {openScheduled.map((r) => (
            <li key={r.id} className="flex items-start gap-2 rounded-card border border-separator bg-surface-raised p-3">
              <div className="min-w-0 flex-1">
                <p className="type-meta m-0 text-text-muted">
                  Sends {formatDateTime(r.sendAt)} in {r.channelName === "Direct message" ? r.channelName : `#${r.channelName}`}
                </p>
                <p className="type-body m-0 mt-1 line-clamp-3 break-words text-text">{r.text}</p>
              </div>
              <Button size="sm" variant="ghost" icon={X} aria-label={`Cancel scheduled message for ${formatDateTime(r.sendAt)}`} onClick={() => void unschedule(r.id)}>
                Cancel
              </Button>
            </li>
          ))}
        </ul>
      </section>
    ) : null;
  const openReminders = reminders.status === "ready" ? reminders.data.filter((r) => !cancelled.has(r.id)) : [];
  const reminderList =
    openReminders.length > 0 ? (
      <section aria-label="Reminders" className="mb-4">
        <h3 className="type-ui m-0 mb-2 inline-flex items-center gap-2 text-text">
          <AlarmClock className="bb-ico" aria-hidden />
          Reminders
        </h3>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {openReminders.map((r) => (
            <li key={r.id} className="flex items-start gap-2 rounded-card border border-separator bg-surface-raised p-3">
              <div className="min-w-0 flex-1">
                <p className="type-meta m-0 text-text-muted">{formatDateTime(r.remindAt)}</p>
                <p className="type-body m-0 mt-1 break-words text-text">{r.note || r.excerpt || "Message"}</p>
                {r.channelId && r.messageId ? (
                  <Link href={chatHref(r.channelId, { message: r.messageId })} scroll={false} className="bb-link type-ui mt-2 inline-flex">
                    Open message
                  </Link>
                ) : null}
              </div>
              <Button size="sm" variant="ghost" icon={X} aria-label={`Cancel reminder for ${formatDateTime(r.remindAt)}`} onClick={() => void cancel(r.id)}>
                Cancel
              </Button>
            </li>
          ))}
        </ul>
      </section>
    ) : null;

  const header = (
    <header className="flex items-center gap-2 border-b border-separator px-4 py-3">
      {onBack ? (
        <Button size="sm" variant="ghost" icon={ArrowLeft} onClick={onBack}>
          Back
        </Button>
      ) : null}
      <h2 className="type-panel-title m-0 inline-flex items-center gap-2 text-text">
        <Bookmark className="bb-ico" aria-hidden />
        Saved
      </h2>
    </header>
  );

  if (first.status === "loading")
    return (
      <section className="flex min-w-0 flex-1 flex-col" aria-label="Saved messages">
        {header}
        <LoadingRegion label="Loading saved messages" className="flex flex-col gap-3 p-4">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </LoadingRegion>
      </section>
    );
  if (first.status === "error")
    return (
      <section className="flex min-w-0 flex-1 flex-col" aria-label="Saved messages">
        {header}
        <PageError error={first.error} onRetry={first.reload} />
      </section>
    );

  const items = [...first.data.items, ...more].filter((i) => !gone.has(i.messageId));
  const hasMore = (cursor === undefined ? first.data.nextCursor : cursor) !== null;

  return (
    <section className="flex min-w-0 flex-1 flex-col" aria-label="Saved messages">
      {header}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {scheduledList}
        {reminderList}
        {items.length === 0 ? (
          <EmptyState icon={Bookmark} title="Nothing saved yet" headingLevel={3}>
            Open the More menu on a message and choose Save message. Only you can see this list.
          </EmptyState>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {items.map((item) => (
              <li key={item.messageId} className="flex items-start gap-2 rounded-card border border-separator bg-surface-raised p-3">
                <div className="min-w-0 flex-1">
                  <p className="type-meta m-0 text-text-muted">
                    {item.authorName} in {item.channelName === "Direct message" ? item.channelName : `#${item.channelName}`}, saved {formatRelative(item.savedAt)}
                  </p>
                  {item.excerpt ? (
                    <p className="type-body m-0 mt-1 break-words text-text">{item.excerpt}</p>
                  ) : (
                    <p className="type-body m-0 mt-1 text-text-muted">Message deleted</p>
                  )}
                  {item.excerpt ? (
                    <Link href={chatHref(item.channelId, { message: item.messageId })} scroll={false} className="bb-link type-ui mt-2 inline-flex">
                      Open message
                    </Link>
                  ) : null}
                </div>
                <Button size="sm" variant="ghost" icon={X} aria-label={`Remove saved message from ${item.authorName}`} onClick={() => void remove(item.messageId)}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        {hasMore ? (
          <div className="mt-3 flex justify-center">
            <Button variant="secondary" busy={busy} busyLabel="Loading..." onClick={() => void loadMore()}>
              Load more
            </Button>
          </div>
        ) : null}
      </div>
    </section>
  );
}
