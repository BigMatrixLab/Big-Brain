"use client";

import type { ReactNode } from "react";
import { CircleDashed } from "lucide-react";
import { useAppearance } from "@/shared/theme/theme-provider";
import type { Holiday, LeaveCalendarEntry } from "@big-brain/types";
import { formatDayKey } from "@big-brain/shared";
import { cx } from "@big-brain/ui";
import { PersonLink } from "@/shared/people/person-link";
import { dayKind, entriesOnDay, entryLabel, monthGrid, monthTitle, PART_LABEL } from "../lib/leave-view";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Name on the first line; the type (Superadmins), the half day and "pending" under it, so a narrow day cell never cuts them off. */
function EntryChip({ e }: { e: LeaveCalendarEntry }) {
  const label = entryLabel(e);
  const half = e.startOn === e.endOn && e.part !== "full" ? PART_LABEL[e.part].toLowerCase() : null;
  const detail = [e.type?.name, half].filter(Boolean).join(", ");
  return (
    <li className="flex min-w-0 flex-col rounded-chip bg-accent-soft px-1.5 py-1 type-meta text-text" title={e.status === "pending" ? `${label}, pending` : label}>
      <PersonLink person={e.person} className="truncate font-semibold" />
      {detail ? (
        <span className="bb-muted truncate">
          <span className="bb-sr">, </span>
          {detail}
        </span>
      ) : null}
      {e.status === "pending" ? (
        <span className="bb-muted flex items-center gap-1">
          <CircleDashed className="bb-ico shrink-0" aria-hidden />
          <span className="bb-sr">, </span>pending
        </span>
      ) : null}
    </li>
  );
}

export interface MonthGridProps {
  month: string;
  entries: readonly LeaveCalendarEntry[];
  holidays: ReadonlyMap<string, Holiday>;
  today: string;
  /** Standard: the card head (the month and its buttons). FUI shows them above the grid instead. */
  head?: ReactNode;
}

/** Sunday to Saturday month grid for desktop and tablet. Weekends and holidays are shaded; holidays carry their name. */
export function MonthGrid({ month, entries, holidays, today, head }: MonthGridProps) {
  const weeks = monthGrid(month);
  // Standard: a table card like every other table, with the month and its buttons in the grey head. FUI keeps its box.
  const fui = useAppearance().theme === "fui";
  return (
    <div className={fui || !head ? "hidden overflow-hidden rounded-card border border-separator bg-surface shadow-card md:block" : "bb-tablecard hidden md:block"}>
      {!fui && head ? <div className="bb-tablecard__title">{head}</div> : null}
      <table className="w-full table-fixed border-collapse" aria-label={`Who is off, ${monthTitle(month)}`}>
        <thead>
          <tr>
            {WEEKDAYS.map((d) => (
              <th key={d} scope="col" className="bb-label type-label border-b border-separator px-2 py-2 text-left fui:uppercase">
                {d}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const kind = dayKind(day, holidays);
                const inMonth = day.startsWith(month);
                const isToday = day === today;
                const off = inMonth ? entriesOnDay(entries, day, holidays) : [];
                return (
                  <td key={day} className={cx("h-28 border-b border-r border-separator p-1.5 align-top", kind !== "work" && "bg-bg", kind === "holiday" && "bg-attention-soft", !inMonth && "opacity-50")}>
                    <div className="mb-1 flex items-center justify-between gap-1">
                      <span className={cx("type-meta inline-flex min-w-6 justify-center", inMonth ? "text-text" : "text-text-muted", isToday && "rounded-pill bg-accent px-1.5 font-semibold text-on-accent")}>
                        {Number(day.slice(8))}
                        {isToday ? <span className="bb-sr">, today</span> : null}
                      </span>
                    </div>
                    {kind === "holiday" && inMonth ? <p className="type-meta m-0 mb-1 truncate font-semibold text-text" title={holidays.get(day)?.name}>{holidays.get(day)?.name}</p> : null}
                    {off.length > 0 ? (
                      <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={`Off on ${formatDayKey(day)}`}>
                        {off.map((e) => (
                          <EntryChip key={e.id} e={e} />
                        ))}
                      </ul>
                    ) : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Phones: a list of the days with someone off or a holiday, instead of a seven-column grid. */
export function DayList({ month, entries, holidays, today }: MonthGridProps) {
  const days = monthGrid(month)
    .flat()
    .filter((d) => d.startsWith(month))
    .map((day) => ({ day, off: entriesOnDay(entries, day, holidays), holiday: holidays.get(day) }))
    .filter((d) => d.off.length > 0 || d.holiday);
  if (days.length === 0) return null;
  return (
    <div className="bb-tablecard bb-cut md:hidden">
      <div className="bb-panel__head bb-tablecard__head" aria-hidden>
        <span>
          <span className="bb-label block">Who is off</span>
        </span>
        <span>
          <span className="bb-panel__meta">{monthTitle(month)}</span>
        </span>
      </div>
      <ul className="m-0 flex list-none flex-col p-0" aria-label={`Who is off, ${monthTitle(month)}`}>
      {days.map(({ day, off, holiday }) => (
        <li key={day} className={cx("flex flex-col gap-2 border-t border-separator p-3 first:border-t-0", holiday && "bg-attention-soft")}>
          <h3 className="type-ui m-0 font-semibold text-text">
            {formatDayKey(day)}
            {day === today ? <span className="bb-muted font-normal"> (today)</span> : null}
          </h3>
          {holiday ? <p className="type-meta m-0 text-text">Holiday: {holiday.name}</p> : null}
          {off.length > 0 ? (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {off.map((e) => (
                <EntryChip key={e.id} e={e} />
              ))}
            </ul>
          ) : null}
        </li>
      ))}
      </ul>
    </div>
  );
}
