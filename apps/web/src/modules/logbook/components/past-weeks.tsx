"use client";

import NextLink from "next/link";
import { CalendarCheck, CircleAlert, RotateCcw } from "lucide-react";
import { formatShortDate } from "@big-brain/shared";
import type { LogBookWeekSummary } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, Panel, SkeletonItem, StatusTag, cx } from "@big-brain/ui";
import type { ResourceResult } from "@/shared/data/use-resource";
import { STATUS_TAG, countLines, weekName, weekRange } from "../lib/week-format";

export interface PastWeeksProps {
  weeks: ResourceResult<LogBookWeekSummary[]>;
  /** The week shown in the editor. */
  selectedWeekId?: string;
  /** Link to a week. */
  hrefFor: (weekId: string) => string;
  /** "Your weeks" or "Nadia's weeks". */
  title: string;
  /** Empty state line. */
  emptyText: string;
}

function detail(week: LogBookWeekSummary): string {
  const parts = [weekRange(week.weekId)];
  if (week.lineCount > 0) parts.push(countLines(week.lineCount));
  if (week.status === "late" && week.submittedAt) parts.push(`Filled in ${formatShortDate(week.submittedAt)}`);
  if (week.editCount > 0) parts.push(`Edited ${week.editCount} ${week.editCount === 1 ? "time" : "times"}`);
  return parts.join(" · ");
}

/** The last ten weeks with their status. Each opens that week in the editor. */
export function PastWeeks({ weeks, selectedWeekId, hrefFor, title, emptyText }: PastWeeksProps) {
  return (
    <Panel title={title} icon={CalendarCheck} meta="Last 10 weeks" bodyClassName="standard:p-2">
      {weeks.status === "loading" && (
        <LoadingRegion label="Loading weeks" className="flex flex-col gap-4 p-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <SkeletonItem key={i} />
          ))}
        </LoadingRegion>
      )}
      {weeks.status === "error" && (
        <EmptyState
          alert
          icon={CircleAlert}
          title="Could not load your weeks"
          action={
            <Button icon={RotateCcw} size="sm" onClick={weeks.reload}>
              Retry
            </Button>
          }
        >
          {weeks.error.message}
        </EmptyState>
      )}
      {weeks.status === "ready" && weeks.data.length === 0 && (
        <EmptyState icon={CalendarCheck} title="No weeks yet">
          {emptyText}
        </EmptyState>
      )}
      {weeks.status === "ready" && weeks.data.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {weeks.data.map((week, index) => {
            const current = week.weekId === selectedWeekId;
            return (
              <li key={week.weekId}>
                <NextLink
                  href={hrefFor(week.weekId)}
                  aria-current={current ? "page" : undefined}
                  className={cx(
                    "flex min-h-11 items-center justify-between gap-3 rounded-control px-3 py-2 text-text no-underline",
                    "hover:bg-surface-raised focus-visible:shadow-focus focus-visible:outline-none",
                    current && "bg-accent-soft hover:bg-accent-soft",
                  )}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="type-ui font-semibold">
                      {weekName(week.weekId)}
                      {index === 0 && <span className="bb-muted font-normal"> · This week</span>}
                    </span>
                    <span className="bb-muted type-meta">{detail(week)}</span>
                  </span>
                  {week.status !== "exempt" && <StatusTag status={STATUS_TAG[week.status]} onPanel />}
                </NextLink>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
