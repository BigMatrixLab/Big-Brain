"use client";

import Link from "next/link";
import type { ActivityEvent } from "@big-brain/types";
import { formatDate, formatDateTime, formatDayKey, formatRelative, formatTime } from "@big-brain/shared";
import { Avatar, LoadingRegion, Skeleton, cx } from "@big-brain/ui";
import { PersonLink } from "@/shared/people/person-link";
import { routes } from "@/shared/nav/routes";
import { groupByDay } from "../lib/project";

/** In the project feed, "this card" becomes a link to the card; otherwise the card is named at the end. */
function Summary({ event, projectId, showCard }: { event: ActivityEvent; projectId: string; showCard: boolean }) {
  if (!showCard || !event.card) return <>{event.summary}</>;
  const link = (
    <Link href={routes.board(projectId, event.card.ref)} className="bb-link">
      <span className="bb-mono">{event.card.ref}</span> {event.card.title}
    </Link>
  );
  const at = event.summary.indexOf("this card");
  if (at < 0) {
    return (
      <>
        {event.summary} on {link}
      </>
    );
  }
  return (
    <>
      {event.summary.slice(0, at)}
      {link}
      {event.summary.slice(at + "this card".length)}
    </>
  );
}

function EventRow({ event, projectId, showCard, relative }: { event: ActivityEvent; projectId: string; showCard: boolean; relative: boolean }) {
  return (
    <li className="flex items-start gap-3 py-2">
      <Avatar name={event.actor.name} color={event.actor.role.color} src={event.actor.avatarUrl} size="sm" className="mt-0.5" />
      <p className="m-0 min-w-0 flex-1 text-[14px] leading-5">
        <PersonLink person={event.actor} colored /> <Summary event={event} projectId={projectId} showCard={showCard} />
        <time dateTime={event.at} title={formatDateTime(event.at)} className="type-meta block text-text-muted">
          {relative ? formatRelative(event.at) : formatTime(event.at)}
        </time>
      </p>
    </li>
  );
}

export interface ActivityFeedProps {
  events: ActivityEvent[];
  projectId: string;
  /** Project feed: group by day and link each card. Card history: a flat list. */
  variant?: "project" | "card";
  className?: string;
}

/** Who did what, when. Newest first. */
export function ActivityFeed({ events, projectId, variant = "project", className }: ActivityFeedProps) {
  if (variant === "card") {
    return (
      <ol className={cx("m-0 list-none p-0", className)}>
        {events.map((e) => (
          <EventRow key={e.id} event={e} projectId={projectId} showCard={false} relative />
        ))}
      </ol>
    );
  }
  return (
    <div className={cx("flex flex-col gap-4", className)}>
      {groupByDay(events).map((group) => (
        <section key={group.day} aria-label={formatDayKey(group.day)}>
          <h3 className="bb-label m-0 border-b border-separator pb-1.5">{formatDayKey(group.day)}</h3>
          <ol className="m-0 list-none p-0">
            {group.items.map((e) => (
              <EventRow key={e.id} event={e} projectId={projectId} showCard relative={false} />
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

export function ActivitySkeleton({ rows = 6, label = "Loading activity" }: { rows?: number; label?: string }) {
  return (
    <LoadingRegion label={label} className="flex flex-col gap-4">
      {Array.from({ length: rows }, (_, i) => (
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
