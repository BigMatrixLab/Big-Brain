"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cx } from "../lib/cx";
import { placePopover, type PopoverPlacement } from "../overlays/position";

/** "HH:MM", 24-hour. */
const isTime = (v: string | undefined): v is string => !!v && /^\d{2}:\d{2}$/.test(v);
const pad = (n: number) => String(n).padStart(2, "0");

/** "15:05" as 12-hour parts: { hour: 3, minute: 5, pm: true }. */
export function splitTime(value: string): { hour: number; minute: number; pm: boolean } {
  const [h = 0, m = 0] = value.split(":").map(Number);
  return { hour: h % 12 === 0 ? 12 : h % 12, minute: m, pm: h >= 12 };
}

/** 12-hour parts back to "HH:MM". */
export function joinTime(hour: number, minute: number, pm: boolean): string {
  return `${pad((hour % 12) + (pm ? 12 : 0))}:${pad(minute)}`;
}

/** "3:05 PM" for "15:05". */
export function displayTime(value: string): string {
  if (!isTime(value)) return value;
  const { hour, minute, pm } = splitTime(value);
  return `${hour}:${pad(minute)} ${pm ? "PM" : "AM"}`;
}

/** Now in Dhaka, rounded up to the next 5 minutes, as "HH:MM". */
function dhakaNow(): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const total = (h * 60 + Math.ceil(m / 5) * 5) % 1440;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** Row height of a wheel, in px. Five rows show: two above the band, two below. */
export const ROW = 36;
const HOURS = Array.from({ length: 12 }, (_, i) => i + 1);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

export interface WheelProps<T> {
  label: string;
  items: readonly T[];
  /** Index of the chosen item. */
  index: number;
  format: (item: T) => string;
  /** Spoken value: "3 o'clock", "05 minutes". */
  speak: (item: T) => string;
  onChange: (index: number) => void;
  autoFocus?: boolean;
  className?: string;
}

/**
 * One wheel: a column that scrolls and snaps a row into the centre band.
 * Rows tilt back and fade with their distance from the band, like a drum.
 * Keyboard: Up and Down by one, Page Up and Page Down by five, Home and End.
 */
export function Wheel<T>({ label, items, index, format, speak, onChange, autoFocus, className }: WheelProps<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(index * ROW);
  const settle = useRef<number | undefined>(undefined);
  const fromCode = useRef(false);

  // Land on the chosen row without animation when the wheel opens.
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = index * ROW;
    setTop(index * ROW);
    if (autoFocus) ref.current?.focus({ preventScroll: true });
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Outside changes (Now, the keyboard) turn the wheel to the new row.
  useEffect(() => {
    const el = ref.current;
    if (!el || Math.round(el.scrollTop / ROW) === index) return;
    fromCode.current = true;
    el.scrollTo({ top: index * ROW, behavior: "smooth" });
  }, [index]);

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    setTop(el.scrollTop);
    window.clearTimeout(settle.current);
    // When the wheel comes to rest, the row in the band is the choice.
    settle.current = window.setTimeout(() => {
      fromCode.current = false;
      const at = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ROW)));
      if (at !== index) onChange(at);
    }, 90);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const last = items.length - 1;
    const moves: Record<string, number> = { ArrowUp: index - 1, ArrowDown: index + 1, PageUp: index - 5, PageDown: index + 5, Home: 0, End: last };
    if (!(event.key in moves)) return;
    event.preventDefault();
    onChange(Math.max(0, Math.min(last, moves[event.key] ?? index)));
  };

  const item = items[index];
  return (
    <div
      ref={ref}
      className={cx("bb-wheel", className)}
      role="spinbutton"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={items.length - 1}
      aria-valuenow={index}
      aria-valuetext={item === undefined ? undefined : speak(item)}
      onScroll={onScroll}
      onKeyDown={onKeyDown}
    >
      <div className="bb-wheel__track" style={{ paddingBlock: ROW * 2 }}>
        {items.map((it, i) => {
          // Rows away from the band lean back and dim.
          const d = (i * ROW - top) / ROW;
          const far = Math.min(Math.abs(d), 3);
          return (
            <button
              key={i}
              type="button"
              tabIndex={-1}
              aria-hidden
              className={cx("bb-wheel__row", i === index && "is-on")}
              style={{ height: ROW, opacity: 1 - far * 0.28, transform: `perspective(240px) rotateX(${Math.max(-60, Math.min(60, -d * 20))}deg) scale(${1 - far * 0.06})` }}
              onClick={() => onChange(i)}
            >
              {format(it)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface TimeWheelProps {
  anchorRef: RefObject<HTMLElement | null>;
  /** "HH:MM" or "". */
  value: string;
  /** Opened from the keyboard: focus goes to the hour wheel. */
  focusWheel: boolean;
  clearable: boolean;
  onSelect: (time: string) => void;
  onClose: (returnFocus: boolean) => void;
}

/**
 * The picker under a time DateField: three wheels (hour, minute, AM or PM)
 * that scroll and snap into one lit band, like a phone's time picker. Every
 * change shows in the field at once. Escape or Done closes; Tab goes round
 * the wheels and buttons.
 */
export function TimeWheel({ anchorRef, value, focusWheel, clearable, onSelect, onClose }: TimeWheelProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<PopoverPlacement | null>(null);
  const [time, setTime] = useState(() => (isTime(value) ? value : dhakaNow()));
  const { hour, minute, pm } = splitTime(time);

  const commit = (next: string) => {
    setTime(next);
    onSelect(next);
  };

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

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [anchorRef, onClose]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" || (event.key === "Enter" && (event.target as HTMLElement).classList.contains("bb-wheel"))) {
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
    } else if (event.key === "Tab" && ref.current) {
      event.preventDefault();
      event.stopPropagation();
      const items = Array.from(ref.current.querySelectorAll<HTMLElement>(".bb-wheel, .bb-cal__foot button:not([disabled])"));
      const i = items.indexOf(document.activeElement as HTMLElement);
      items[(i + (event.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
    }
  };

  return createPortal(
    <div
      ref={ref}
      data-bb-overlay=""
      role="dialog"
      aria-label="Choose a time"
      className="bb-cal bb-timewheel fixed z-[70]"
      style={{ top: placement?.top ?? 0, left: placement?.left ?? 0, visibility: placement ? "visible" : "hidden" }}
      onKeyDown={onKeyDown}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (next && (ref.current?.contains(next) || anchorRef.current?.contains(next))) return;
        if (next) onClose(false);
      }}
    >
      <div className="bb-timewheel__body" style={{ height: ROW * 5 }}>
        {/* The band the chosen row sits in, drawn behind the wheels. */}
        <span className="bb-timewheel__band" style={{ top: ROW * 2, height: ROW }} aria-hidden />
        <Wheel label="Hour" items={HOURS} index={hour - 1} format={(h) => String(h)} speak={(h) => `${h} o'clock`} onChange={(i) => commit(joinTime(i + 1, minute, pm))} autoFocus={focusWheel} className="bb-wheel--hour" />
        <span className="bb-timewheel__colon" aria-hidden>
          :
        </span>
        <Wheel label="Minutes" items={MINUTES} index={minute} format={pad} speak={(m) => `${pad(m)} minutes`} onChange={(i) => commit(joinTime(hour, i, pm))} className="bb-wheel--minute" />
        <Wheel label="AM or PM" items={["AM", "PM"] as const} index={pm ? 1 : 0} format={(p) => p} speak={(p) => p} onChange={(i) => commit(joinTime(hour, minute, i === 1))} className="bb-wheel--period" />
      </div>

      <div className="bb-cal__foot">
        <button type="button" className="bb-cal__link" onClick={() => commit(dhakaNow())}>
          Now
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
        <button type="button" className="bb-cal__link bb-timewheel__done" onClick={() => onClose(true)}>
          Done
        </button>
      </div>
    </div>,
    document.body,
  );
}
