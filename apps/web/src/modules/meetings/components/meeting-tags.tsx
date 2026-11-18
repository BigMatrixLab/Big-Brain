"use client";

import { CircleX, Clock, Play, RefreshCw, User } from "lucide-react";
import type { MeetingSummary } from "@big-brain/types";
import { StatusTag, cx } from "@big-brain/ui";
import { describeRecurrence } from "../lib/recurrence";
import { startsSoonLabel } from "../lib/time";

export function OrganizerTag({ onPanel }: { onPanel?: boolean }) {
  return (
    <StatusTag tone="neutral" icon={User} onPanel={onPanel}>
      Organiser
    </StatusTag>
  );
}

export function CancelledTag({ onPanel }: { onPanel?: boolean }) {
  return (
    <StatusTag tone="red" icon={CircleX} onPanel={onPanel}>
      Cancelled
    </StatusTag>
  );
}

/** "On now" or "Starts in 20 min", for scheduled meetings close to now. */
export function TimingTag({ meeting, now, onPanel }: { meeting: Pick<MeetingSummary, "start" | "end" | "status">; now: number; onPanel?: boolean }) {
  if (meeting.status === "cancelled") return null;
  const label = startsSoonLabel(meeting.start, meeting.end, now);
  if (!label) return null;
  const live = label === "On now";
  return (
    <StatusTag tone={live ? "signal" : "amber"} icon={live ? Play : Clock} onPanel={onPanel}>
      {label}
    </StatusTag>
  );
}

/**
 * "Weekly on Sunday" with a repeat icon, for occurrences of a series.
 * The vocabulary has no repeat icon yet, so it borrows refresh-cw (reported as a gap).
 */
export function RepeatLabel({ series, className }: { series: MeetingSummary["series"]; className?: string }) {
  if (!series) return null;
  return (
    <span className={cx("inline-flex min-w-0 items-center gap-1", className)}>
      <RefreshCw className="bb-ico shrink-0" aria-hidden />
      <span className="truncate">{describeRecurrence(series.recurrence, series.start)}</span>
    </span>
  );
}
