"use client";

import { CalendarDays } from "lucide-react";
import { formatDateTime, formatShortDhakaDate, logWeekFor } from "@big-brain/shared";
import type { LogBookStatus } from "@big-brain/types";
import { Panel, StatusTag, WeekRail, type WeekRailProps } from "@big-brain/ui";
import { STATUS_TAG, countLines } from "../lib/week-format";

export interface WeekCardProps extends Omit<WeekRailProps, "showNote" | "className"> {
  /** "Your week", "Nadia's week". */
  title: string;
  status: LogBookStatus;
  lineCount: number;
  submittedAt?: string | null;
}

/**
 * The week as a card, like Home's "This week's log": the week navigator and
 * the five days, then the facts as labelled readouts (status, lines, due,
 * reminder) instead of a sentence. Looks: `.bb-logfacts`.
 */
export function WeekCard({ title, status, lineCount, submittedAt, ...rail }: WeekCardProps) {
  const week = logWeekFor(rail.week);
  const now = new Date(rail.now ?? Date.now()).getTime();
  const over = now > week.end.getTime();
  const days = new Set(rail.loggedDays ?? []).size;
  const done = status === "submitted" || status === "late";

  return (
    <Panel title={title} headingLevel={2} icon={CalendarDays} meta={`${days} / 5 days`}>
      <div className="flex min-w-0 flex-col gap-4">
        <WeekRail {...rail} showNote={false} />
        <dl className="bb-logfacts">
          <div>
            <dt>Status</dt>
            <dd>{status === "exempt" ? "Exempt" : <StatusTag status={STATUS_TAG[status]} onPanel />}</dd>
          </div>
          <div>
            <dt>Lines</dt>
            <dd>{countLines(lineCount)}</dd>
          </div>
          {done && submittedAt ? (
            <div>
              <dt>Submitted</dt>
              <dd>{formatDateTime(submittedAt)}</dd>
            </div>
          ) : (
            <div className={over ? "is-late" : undefined}>
              <dt>{over ? "Was due" : "Due"}</dt>
              <dd>
                {formatShortDhakaDate(week.end)} <small>11:59 PM Dhaka</small>
              </dd>
            </div>
          )}
          {done ? null : (
            <div>
              <dt>{over ? "Fill in" : "Reminder"}</dt>
              <dd>{over ? <span>Marked Late</span> : <>Fri <small>10 AM by email</small></>}</dd>
            </div>
          )}
        </dl>
      </div>
    </Panel>
  );
}
