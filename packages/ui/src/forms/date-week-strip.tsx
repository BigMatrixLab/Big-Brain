"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { formatDayKey } from "@big-brain/shared";
import { Button } from "../actions/button";
import { IconButton } from "../actions/icon-button";
import { cx } from "../lib/cx";
import { addDays } from "./date-calendar";

const SHORT = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const isDay = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const weekday = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();
const sundayOf = (day: string) => addDays(day, -weekday(day));

export interface DateWeekStripProps {
  /** "YYYY-MM-DD" or "". */
  value: string;
  today: string;
  min?: string;
  max?: string;
  onSelect: (day: string) => void;
  /** Opens the full month (DateCalendar). */
  onOpenMonth: () => void;
  /** Escape in the strip: hand focus back to the field. */
  onEscape?: () => void;
  /** True while the month is open over it: the strip leaves the tab order and the accessibility tree. */
  inactive?: boolean;
}

/**
 * Standard's date field (decision D4.7, option B): the week of the chosen day as
 * a strip, with the full month on demand. FUI hides it (`fui:hidden`) and keeps
 * its field and calendar as they are. Left and Right move a day, Up and Down a
 * week, Home and End go to the week's ends, Enter or Space picks, Escape goes
 * back to the field.
 */
export function DateWeekStrip({ value, today, min, max, onSelect, onOpenMonth, onEscape, inactive }: DateWeekStripProps) {
  const [focusDay, setFocusDay] = useState(() => (isDay(value) ? value : today));
  const follow = useRef(false);
  const dayRefs = useRef(new Map<string, HTMLButtonElement>());

  // A value picked elsewhere (typed, calendar, quick pick) brings its week into view.
  useEffect(() => {
    if (isDay(value)) setFocusDay(value);
  }, [value]);

  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    dayRefs.current.get(focusDay)?.focus();
  }, [focusDay]);

  const inRange = (day: string) => (!min || day >= min) && (!max || day <= max);
  const start = sundayOf(focusDay);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const prevOk = !min || addDays(start, -1) >= min;
  const nextOk = !max || addDays(start, 7) <= max;

  const move = (event: KeyboardEvent<HTMLButtonElement>, day: string) => {
    if (event.key === "Escape" && onEscape) {
      // Back to the field only, not out of a dialog around it.
      event.preventDefault();
      event.stopPropagation();
      onEscape();
      return;
    }
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(day, -1),
      ArrowRight: () => addDays(day, 1),
      ArrowUp: () => addDays(day, -7),
      ArrowDown: () => addDays(day, 7),
      Home: () => sundayOf(day),
      End: () => addDays(sundayOf(day), 6),
    };
    const to = moves[event.key];
    if (!to) return;
    event.preventDefault();
    follow.current = true;
    setFocusDay(to());
  };

  return (
    <div
      className="bb-weekstrip fui:hidden"
      inert={inactive || undefined}
      // Clicks keep focus where it is (in the field), so the strip stays open in every browser.
      onMouseDown={(event) => event.preventDefault()}
    >
      <div className="bb-weekstrip__days" role="group" aria-label={`Week of ${formatDayKey(start)}`}>
        {days.map((day, slot) => {
          const ok = inRange(day);
          const dow = weekday(day);
          return (
            <button
              // Keyed by weekday, not date: moving into the next week keeps the focused button
              // mounted, so focus never drops to the page (which would fold an empty field's strip).
              key={slot}
              ref={(node) => {
                if (node) dayRefs.current.set(day, node);
                else dayRefs.current.delete(day);
              }}
              type="button"
              tabIndex={day === focusDay ? 0 : -1}
              className={cx("bb-weekstrip__day", dow >= 5 && "is-weekend", day === today && "is-today")}
              aria-label={formatDayKey(day)}
              aria-pressed={day === value}
              aria-current={day === today ? "date" : undefined}
              aria-disabled={ok ? undefined : true}
              onClick={() => {
                if (ok) onSelect(day);
              }}
              onFocus={() => {
                if (day !== focusDay) setFocusDay(day);
              }}
              onKeyDown={(event) => move(event, day)}
            >
              <small aria-hidden>{SHORT[dow]}</small>
              {Number(day.slice(8))}
            </button>
          );
        })}
      </div>
      <div className="bb-weekstrip__bar">
        <span className="bb-weekstrip__nav">
          <IconButton
            label="Previous week"
            icon={ChevronLeft}
            size="sm"
            variant="secondary"
            disabled={!prevOk}
            onClick={() => setFocusDay(addDays(focusDay, -7))}
          />
          <IconButton
            label="Next week"
            icon={ChevronRight}
            size="sm"
            variant="secondary"
            disabled={!nextOk}
            onClick={() => setFocusDay(addDays(focusDay, 7))}
          />
        </span>
        <Button variant="ghost" size="sm" icon={Calendar} aria-haspopup="dialog" onClick={onOpenMonth}>
          Open the month
        </Button>
      </div>
    </div>
  );
}
