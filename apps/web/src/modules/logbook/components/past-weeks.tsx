"use client";

import NextLink from "next/link";
import { CalendarCheck, CircleAlert, History, ListChecks, RotateCcw } from "lucide-react";
import { formatShortDate } from "@big-brain/shared";
import type { LogBookWeekSummary } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, Panel, SkeletonItem, StatusTag, cx } from "@big-brain/ui";
import type { ResourceResult } from "@/shared/data/use-resource";
import { ROW_LINK } from "@/modules/dashboards/components/pieces";
import { STATUS_TAG, countLines, weekName, weekRange, weekShortName } from "../lib/week-format";
import { MetaChip } from "./meta-chip";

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

/** The tone bar on the left of each row: green on time, amber late, red missing. */
const ROW_TONE: Partial<Record<LogBookWeekSummary["status"], string>> = {
  submitted: "is-done",
  late: "is-due-soon",
  missing: "is-overdue",
};

/** "8 / 10": weeks submitted on time, out of the weeks that are over or done. A short figure, so FUI shows it in the top bar. */
function onTime(weeks: LogBookWeekSummary[]): string {
  const counted = weeks.filter((w) => w.status !== "draft" && w.status !== "exempt");
  return `${counted.filter((w) => w.status === "submitted").length} / ${counted.length}`;
}

/**
 * The last ten weeks with their status. Each opens that week in the editor.
 * The week code chip names the week, so the row's title is its dates and the
 * counts are icon chips.
 */
export function PastWeeks({ weeks, selectedWeekId, hrefFor, title, emptyText }: PastWeeksProps) {
  return (
    <Panel
      title={title}
      icon={CalendarCheck}
      meta={weeks.status === "ready" ? onTime(weeks.data) : "Last 10 weeks"}
      bodyClassName="standard:px-1.5 standard:py-1.5"
    >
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
        <ul className="m-0 flex list-none flex-col p-0" aria-label={`${title}, last 10 weeks`}>
          {weeks.data.map((week, index) => {
            const current = week.weekId === selectedWeekId;
            return (
              <li key={week.weekId}>
                <NextLink
                  href={hrefFor(week.weekId)}
                  aria-current={current ? "page" : undefined}
                  className={cx(ROW_LINK, "bb-weekrow", ROW_TONE[week.status], current && "is-current")}
                >
                  <span aria-hidden className="bb-weekrow__num">
                    {weekShortName(week.weekId)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="flex min-w-0 items-center justify-between gap-2">
                      <span className="bb-row__title type-ui truncate">
                        <span className="bb-sr">{weekName(week.weekId)}, </span>
                        <span className="font-semibold">{weekRange(week.weekId)}</span>
                      </span>
                      {week.status !== "exempt" && <StatusTag status={STATUS_TAG[week.status]} onPanel className="shrink-0" />}
                    </span>
                    <span className="flex flex-wrap gap-1">
                      {index === 0 ? <MetaChip tone="accent">This week</MetaChip> : null}
                      <MetaChip icon={ListChecks} tone={week.lineCount === 0 ? "muted" : undefined}>
                        {week.lineCount === 0 ? "No lines" : countLines(week.lineCount)}
                      </MetaChip>
                      {week.status === "late" && week.submittedAt ? (
                        <MetaChip icon={CalendarCheck} tone="attention">
                          Filled {formatShortDate(week.submittedAt)}
                        </MetaChip>
                      ) : null}
                      {week.editCount > 0 ? (
                        <MetaChip icon={History}>{week.editCount === 1 ? "1 edit" : `${week.editCount} edits`}</MetaChip>
                      ) : null}
                    </span>
                  </span>
                </NextLink>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
