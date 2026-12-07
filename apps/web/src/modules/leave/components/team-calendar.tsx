"use client";

import { CalendarCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { dhakaDayKey } from "@big-brain/shared";
import { Button, cx, IconButton, LoadingRegion, Panel, Skeleton } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { useEntityFilter } from "@/shell/entity-filter";
import { entriesOnDay, gridRange, holidayMap, monthOfDay, monthTitle, shiftMonth } from "../lib/leave-view";
import { LeaveError } from "./leave-parts";
import { DayList, MonthGrid } from "./month-grid";
import { OffTodayBody, useOffToday } from "./off-today";

/** Team calendar: today's "Off today" list, then a month of who is off. The top bar's entity filter applies. */
export function TeamCalendar({ month, onMonthChange }: { month: string; onMonthChange: (month: string) => void }) {
  const { entity } = useEntityFilter();
  const { can } = useViewer();
  const today = dhakaDayKey(Date.now());
  const { from, to } = gridRange(month);
  const calendar = useResource(() => api.leave.calendar({ from, to, entity }), [from, to, entity]);
  const off = useOffToday(entity);
  const thisMonth = monthOfDay(today);

  const inMonth = calendar.status === "ready" ? calendar.data.entries.filter((e) => e.endOn >= `${month}-01` && e.startOn <= `${month}-31`) : [];
  const holidays = calendar.status === "ready" ? holidayMap(calendar.data.holidays) : new Map();
  // The month buttons: full size above the grid (FUI, phones), small in Standard's card head.
  const navButtons = (size?: "sm") => (
    <div className="flex items-center gap-2">
      <IconButton label="Previous month" icon={ChevronLeft} variant="secondary" size={size} onClick={() => onMonthChange(shiftMonth(month, -1))} />
      <Button variant="secondary" size={size} disabled={month === thisMonth} onClick={() => onMonthChange(thisMonth)}>
        This month
      </Button>
      <IconButton label="Next month" icon={ChevronRight} variant="secondary" size={size} onClick={() => onMonthChange(shiftMonth(month, 1))} />
    </div>
  );
  const nav = navButtons();
  const anyoneOff = calendar.status === "ready" && Array.from({ length: 31 }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`).some((d) => entriesOnDay(inMonth, d, holidays).length > 0);

  return (
    <div className="flex flex-col gap-5">
      <Panel title="Off today" headingLevel={2} icon={CalendarCheck} meta={off.status === "ready" ? `${off.data.length} ${off.data.length === 1 ? "person" : "people"}` : undefined}>
        <OffTodayBody off={off} />
      </Panel>

      <section aria-label="Month view" className="flex flex-col gap-3">
        {/* Standard on wider screens: the month and its buttons sit in the calendar card's head instead (phones keep this row). */}
        <div className={cx("flex flex-wrap items-center justify-between gap-3", calendar.status === "ready" && "standard:md:hidden")}>
          <h2 className="type-section m-0 text-text" aria-live="polite">
            {monthTitle(month)}
          </h2>
          {nav}
        </div>
        {calendar.status === "loading" ? (
          <LoadingRegion label="Loading the calendar" className="flex flex-col gap-3">
            <Skeleton shape="block" height={360} />
          </LoadingRegion>
        ) : calendar.status === "error" ? (
          <LeaveError title="Could not load the calendar" message={calendar.error.message} onRetry={calendar.reload} />
        ) : (
          <>
            <p className="bb-muted type-meta m-0" aria-live="polite">
              {anyoneOff ? `${can("superadmin") ? "Pending requests are marked pending. " : ""}Weekends and company holidays are shaded.` : `Nobody is off in ${monthTitle(month)}. Weekends and company holidays are shaded.`}
            </p>
            <MonthGrid
              month={month}
              entries={inMonth}
              holidays={holidays}
              today={today}
              head={
                <>
                  <span className="bb-tablecard__name">
                    <h2 className="bb-tablecard__heading" aria-live="polite">
                      {monthTitle(month)}
                    </h2>
                  </span>
                  <span className="bb-tablecard__actions">{navButtons("sm")}</span>
                </>
              }
            />
            <DayList month={month} entries={inMonth} holidays={holidays} today={today} />
          </>
        )}
      </section>
    </div>
  );
}
