"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { formatDayKey } from "@big-brain/shared";
import { cx } from "../lib/cx";
import { placePopover, type PopoverPlacement } from "../overlays/position";

const WEEKDAYS = [
  { short: "Su", long: "Sunday" },
  { short: "Mo", long: "Monday" },
  { short: "Tu", long: "Tuesday" },
  { short: "We", long: "Wednesday" },
  { short: "Th", long: "Thursday" },
  { short: "Fr", long: "Friday" },
  { short: "Sa", long: "Saturday" },
];

const isDay = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toKey = (date: Date) => date.toISOString().slice(0, 10);

export function addDays(day: string, days: number): string {
  const date = toDate(day);
  date.setUTCDate(date.getUTCDate() + days);
  return toKey(date);
}

/** The same day of the month `months` away, clamped to the month's last day (31 Jan + 1 = 28 Feb). */
export function addMonths(day: string, months: number): string {
  const date = toDate(day);
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(date.getUTCDate(), last));
  return toKey(target);
}

/** Six weeks from the Sunday on or before the 1st, so the grid never changes height. */
export function monthGrid(month: string): string[] {
  const first = toDate(`${month.slice(0, 7)}-01`);
  const start = addDays(toKey(first), -first.getUTCDay());
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

const monthName = (day: string) => toDate(day).toLocaleString("en-GB", { month: "long", timeZone: "UTC" });

export interface DateCalendarProps {
  /** The control the calendar opens under. */
  anchorRef: RefObject<HTMLElement | null>;
  /** "YYYY-MM-DD" or "". */
  value: string;
  min?: string;
  max?: string;
  today: string;
  /** Opened from the keyboard: focus goes to the day grid. From a click, focus stays in the field. */
  focusGrid: boolean;
  /** Shows "Clear" when there is a value. */
  clearable: boolean;
  onSelect: (day: string) => void;
  /** `returnFocus`: put focus back in the field. */
  onClose: (returnFocus: boolean) => void;
}

/**
 * The month calendar under a DateField, drawn by the theme (FUI: a HUD readout
 * grid) instead of the browser's own picker. Arrow keys move by day and week,
 * Page Up and Page Down by month (with Shift, by year), Home and End to the
 * week's ends, Enter picks, Escape closes.
 */
export function DateCalendar({ anchorRef, value, min, max, today, focusGrid, clearable, onSelect, onClose }: DateCalendarProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [focusDay, setFocusDay] = useState(() => (isDay(value) ? value : today));
  /** Set when focus should follow the highlighted day (keyboard open, arrow keys); not for the month buttons. */
  const follow = useRef(focusGrid);
  const [placement, setPlacement] = useState<PopoverPlacement | null>(null);
  const dayRefs = useRef(new Map<string, HTMLButtonElement>());

  const inRange = (day: string) => (!min || day >= min) && (!max || day <= max);
  const clamp = (day: string) => (min && day < min ? min : max && day > max ? max : day);
  const month = focusDay.slice(0, 7);
  const days = monthGrid(focusDay);
  const title = `${monthName(focusDay)} ${focusDay.slice(0, 4)}`;

  // Follow the field when the page or a sheet scrolls.
  useLayoutEffect(() => {
    const place = () => {
      const a = anchorRef.current?.getBoundingClientRect();
      const el = ref.current;
      if (!a || !el) return;
      setPlacement(placePopover(a, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }));
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchorRef]);

  // Keyboard users move real focus with the highlighted day.
  useEffect(() => {
    if (!follow.current || !placement) return;
    follow.current = false;
    dayRefs.current.get(focusDay)?.focus();
  }, [placement, focusDay]);

  // A press outside the calendar and its field closes it.
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [anchorRef, onClose]);

  const go = (day: string) => {
    const next = clamp(day);
    follow.current = next !== focusDay;
    setFocusDay(next);
  };

  const onGridKeyDown = (event: ReactKeyboardEvent<HTMLTableElement>) => {
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(focusDay, -1),
      ArrowRight: () => addDays(focusDay, 1),
      ArrowUp: () => addDays(focusDay, -7),
      ArrowDown: () => addDays(focusDay, 7),
      Home: () => addDays(focusDay, -toDate(focusDay).getUTCDay()),
      End: () => addDays(focusDay, 6 - toDate(focusDay).getUTCDay()),
      PageUp: () => addMonths(focusDay, event.shiftKey ? -12 : -1),
      PageDown: () => addMonths(focusDay, event.shiftKey ? 12 : 1),
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    go(move());
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    // Portalled, but React bubbles keys to a Modal or Sheet around the field: keep Escape here.
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
    } else if (event.key === "Tab" && ref.current) {
      // Tab goes round the calendar's controls (months, day, Today, Clear); Escape leaves.
      event.preventDefault();
      event.stopPropagation();
      const items = Array.from(ref.current.querySelectorAll<HTMLButtonElement>("button:not([disabled])")).filter(
        (b) => !b.classList.contains("bb-cal__day") || b.tabIndex === 0,
      );
      const at = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = items[(at + (event.shiftKey ? -1 : 1) + items.length) % items.length];
      next?.focus();
    }
  };

  const pick = (day: string) => {
    if (!inRange(day)) return;
    onSelect(day);
    onClose(true);
  };

  const todayOk = inRange(today);

  return createPortal(
    <div
      ref={ref}
      data-bb-overlay=""
      role="dialog"
      aria-label="Choose a date"
      className="bb-cal fixed z-[70]"
      style={{ top: placement?.top ?? 0, left: placement?.left ?? 0, visibility: placement ? "visible" : "hidden" }}
      onKeyDown={onKeyDown}
      // Clicks keep focus where it is (in the field, or on the grid for keyboard users).
      onMouseDown={(event) => event.preventDefault()}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (next && (ref.current?.contains(next) || anchorRef.current?.contains(next))) return;
        if (next) onClose(false);
      }}
    >
      <div className="bb-cal__head">
        <button type="button" className="bb-cal__nav" aria-label="Previous month" title="Previous month" onClick={() => setFocusDay(clamp(addMonths(focusDay, -1)))}>
          <ChevronLeft className="bb-ico" aria-hidden />
        </button>
        <span className="bb-cal__title" aria-live="polite">
          <span className="bb-cal__month">{monthName(focusDay)}</span>
          <span className="bb-cal__year">{focusDay.slice(0, 4)}</span>
        </span>
        <button type="button" className="bb-cal__nav" aria-label="Next month" title="Next month" onClick={() => setFocusDay(clamp(addMonths(focusDay, 1)))}>
          <ChevronRight className="bb-ico" aria-hidden />
        </button>
      </div>
      <table role="grid" aria-label={title} className="bb-cal__grid" onKeyDown={onGridKeyDown}>
        <thead>
          <tr>
            {WEEKDAYS.map((d) => (
              <th key={d.short} scope="col" abbr={d.long}>
                {d.short}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 6 }, (_, week) => (
            <tr key={week}>
              {days.slice(week * 7, week * 7 + 7).map((day) => {
                const selected = day === value;
                const ok = inRange(day);
                return (
                  <td key={day} aria-selected={selected}>
                    <button
                      ref={(node) => {
                        if (node) dayRefs.current.set(day, node);
                        else dayRefs.current.delete(day);
                      }}
                      type="button"
                      tabIndex={day === focusDay ? 0 : -1}
                      className={cx(
                        "bb-cal__day",
                        day.slice(0, 7) !== month && "is-outside",
                        day === today && "is-today",
                        selected && "is-selected",
                        day === focusDay && "is-focus",
                      )}
                      aria-label={`${formatDayKey(day)}${day === today ? ", today" : ""}`}
                      aria-current={day === today ? "date" : undefined}
                      aria-disabled={ok ? undefined : true}
                      onClick={() => pick(day)}
                      onFocus={() => {
                        if (day !== focusDay) setFocusDay(day);
                      }}
                    >
                      {Number(day.slice(8))}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="bb-cal__foot">
        <button type="button" className="bb-cal__link" disabled={!todayOk} onClick={() => pick(today)}>
          Today
        </button>
        {clearable && value ? (
          <button
            type="button"
            className="bb-cal__link"
            onClick={() => {
              onSelect("");
              onClose(true);
            }}
          >
            <X className="bb-ico" aria-hidden />
            Clear
          </button>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
