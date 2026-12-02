"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { CircleAlert, History, RotateCcw } from "lucide-react";
import type { TimelineEvent, TimelineKind, TimelinePage } from "@big-brain/types";
import { formatDateTime, formatDayKey, formatRelative } from "@big-brain/shared";
import { Avatar, Button, EmptyState, LoadingRegion, Panel, Skeleton } from "@big-brain/ui";
import { useResource } from "@/shared/data/use-resource";
import { PersonLink } from "@/shared/people/person-link";
import { groupEventsByDay } from "./group";

const KIND_LABEL: Record<TimelineKind, string> = {
  card: "Cards",
  finance: "Finance",
  fund_tracker: "Fund tracker",
  leave: "Leave",
  document: "Documents",
  audit: "Audit",
};

function EventRow({ event }: { event: TimelineEvent }) {
  return (
    <li className="flex items-start gap-3 py-2">
      {event.actor ? <Avatar name={event.actor.name} color={event.actor.role.color} src={event.actor.avatarUrl} size="sm" className="mt-0.5" /> : null}
      <p className="m-0 min-w-0 flex-1 text-[14px] leading-5">
        {event.actor ? <PersonLink person={event.actor} colored /> : null}{" "}
        {event.href ? (
          <Link href={event.href} className="bb-link">
            {event.summary}
          </Link>
        ) : (
          event.summary
        )}
        <span className="type-meta block text-text-muted">
          <time dateTime={event.at} title={formatDateTime(event.at)}>
            {formatRelative(event.at)}
          </time>
          {" · "}
          {KIND_LABEL[event.kind]}
        </span>
      </p>
    </li>
  );
}

function TimelineSkeleton({ label }: { label: string }) {
  return (
    <LoadingRegion label={label} className="flex flex-col gap-4">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-start gap-3" aria-hidden>
          <Skeleton shape="avatar" width={24} />
          <span className="flex flex-1 flex-col gap-1.5">
            <Skeleton width={i % 2 ? "70%" : "55%"} />
            <Skeleton width={60} height={10} />
          </span>
        </div>
      ))}
    </LoadingRegion>
  );
}

export interface TimelineListProps {
  /** Loads one page: the newest events, or the ones older than `before`. */
  load: (before?: string) => Promise<TimelinePage>;
  /** Reloads from the newest event when these change (the person or project id). */
  deps: readonly unknown[];
  /** One line under the empty title. */
  emptyHint: string;
  /** Shown in the empty state, for example a link to the board. */
  emptyAction?: ReactNode;
  className?: string;
}

/** The Activity tab of a person or a project: a day-grouped, newest-first list with a Load older button. */
export function TimelineList({ load, deps, emptyHint, emptyAction, className }: TimelineListProps) {
  const first = useResource(() => load(), deps);
  const [older, setOlder] = useState<TimelineEvent[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  // A fresh first page (new person, Retry, mock settings) drops the older pages and restarts the cursor.
  useEffect(() => {
    setOlder([]);
    setMoreError(null);
    setCursor(first.status === "ready" ? first.data.nextCursor : null);
  }, [first.status, first.data]);

  if (first.status === "loading") return <TimelineSkeleton label="Loading activity" />;
  if (first.status === "error") {
    return (
      <EmptyState
        alert
        icon={CircleAlert}
        title="Could not load activity"
        panel
        headingLevel={2}
        className="bb-empty--danger"
        action={
          <Button icon={RotateCcw} onClick={first.reload}>
            Retry
          </Button>
        }
      >
        {first.error.message}
      </EmptyState>
    );
  }

  const events = [...first.data.events, ...older];
  if (events.length === 0) {
    return (
      <EmptyState icon={History} title="No activity yet" panel headingLevel={2} action={emptyAction}>
        {emptyHint}
      </EmptyState>
    );
  }

  const loadOlder = async () => {
    if (!cursor || busy) return;
    setBusy(true);
    setMoreError(null);
    try {
      const next = await load(cursor);
      setOlder((current) => [...current, ...next.events]);
      setCursor(next.nextCursor);
    } catch (error) {
      setMoreError(error instanceof Error ? error.message : "Could not load older activity.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Activity" icon={History} headingLevel={2} meta="Newest first" className={className}>
      <div className="flex flex-col gap-4">
        {groupEventsByDay(events).map((group) => (
          <section key={group.day} aria-label={formatDayKey(group.day)}>
            <h3 className="bb-label m-0 border-b border-separator pb-1.5">{formatDayKey(group.day)}</h3>
            <ol className="m-0 list-none p-0">
              {group.items.map((e) => (
                <EventRow key={e.id} event={e} />
              ))}
            </ol>
          </section>
        ))}
        {moreError ? (
          <p role="alert" className="type-ui m-0 text-danger">
            {moreError}
          </p>
        ) : null}
        {cursor ? (
          <Button variant="secondary" className="self-start" onClick={loadOlder} busy={busy} busyLabel="Loading">
            Load older
          </Button>
        ) : null}
      </div>
    </Panel>
  );
}
