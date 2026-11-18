import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { MapPin, Video } from "lucide-react";
import { dhakaDayKey, dhakaToUtc, formatShortDate, formatTime } from "@big-brain/shared";
import { cx } from "../lib/cx";

type Instant = Date | string | number;

export interface TimeRailEvent {
  id: string;
  title: string;
  start: Instant;
  end: Instant;
  /** Online meetings show a video icon, in-person ones a pin. */
  kind?: "online" | "in-person";
  /** Overrides the icon chosen by `kind`. */
  icon?: LucideIcon;
  /** Room or link name, shown on hover and focus. */
  place?: string;
  /** Overrides the block tint, as a CSS colour token, for example "var(--success)". */
  tone?: string;
}

export interface TimeRailProps {
  events: readonly TimeRailEvent[];
  /** Accessible name, for example "Meetings today". */
  label: string;
  /** The day to show. Defaults to the day of `now`. */
  day?: Instant;
  /** Current time. Defaults to the clock, updated every minute after mount. */
  now?: Instant;
  /** First hour on the axis, Dhaka time. Default 9. */
  startHour?: number;
  /** Last hour on the axis, Dhaka time. Default 17. */
  endHour?: number;
  /** Hours between axis labels. Default 2. */
  hourStep?: number;
  /** Opens the event's detail sheet. Without it events are focusable for their tooltip only. */
  onEventSelect?: (event: TimeRailEvent) => void;
  /** Shown on the rail when there are no events. Default "No meetings". */
  empty?: ReactNode;
  className?: string;
}

const MINUTE = 60_000;

function ms(input: Instant): number {
  return (input instanceof Date ? input : new Date(input)).getTime();
}

/** Current time after mount, refreshed every minute. Null during the static render so hydration matches. */
function useClock(fixed: Instant | undefined): number | null {
  const [now, setNow] = useState<number | null>(fixed === undefined ? null : ms(fixed));
  useEffect(() => {
    if (fixed !== undefined) {
      setNow(ms(fixed));
      return;
    }
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), MINUTE);
    return () => clearInterval(timer);
  }, [fixed]);
  return now;
}

/** Event placement and emphasis, as percentages of the rail. Exported for tests. */
export function layoutTimeRail(
  events: readonly TimeRailEvent[],
  railStart: number,
  railEnd: number,
  now: number | null,
): Array<{ event: TimeRailEvent; left: number; width: number; past: boolean; next: boolean }> {
  const span = railEnd - railStart;
  const sorted = events.slice().sort((a, b) => ms(a.start) - ms(b.start));
  const nextId = now === null ? undefined : sorted.find((e) => ms(e.end) > now)?.id;
  return sorted.map((event) => {
    const start = Math.max(ms(event.start), railStart);
    const end = Math.min(ms(event.end), railEnd);
    const left = ((start - railStart) / span) * 100;
    const width = Math.max(((end - start) / span) * 100, 0);
    return { event, left, width, past: now !== null && ms(event.end) <= now, next: event.id === nextId };
  });
}

/**
 * TimeRail. Spec: design/components/standard/TimeRail.
 * A day of meetings on a horizontal axis with a Now line. Times are Dhaka time.
 * The events are also a list, so screen readers get title, time and place in order.
 */
export function TimeRail({
  events,
  label,
  day,
  now: nowProp,
  startHour = 9,
  endHour = 17,
  hourStep = 2,
  onEventSelect,
  empty = "No meetings",
  className,
}: TimeRailProps) {
  const now = useClock(nowProp);
  const [tip, setTip] = useState<{ id: string; text: string; x: number; y: number } | null>(null);
  const outerRef = useRef<HTMLDivElement>(null);

  const showTip = (id: string, text: string, target: HTMLElement) => {
    const outer = outerRef.current;
    if (!outer) return;
    const box = target.getBoundingClientRect();
    const origin = outer.getBoundingClientRect();
    setTip({ id, text, x: Math.max(0, box.left - origin.left), y: box.bottom - origin.top + 8 });
  };
  const hideTip = (id: string) => setTip((t) => (t?.id === id ? null : t));

  const anchor = day ?? now ?? events[0]?.start ?? null;
  if (anchor === null) return <div className={cx("bb-timerail", className)} aria-busy="true" aria-label={label} />;

  const [y, m, d] = dhakaDayKey(anchor).split("-").map(Number) as [number, number, number];
  const railStart = dhakaToUtc(y, m, d, startHour).getTime();
  const railEnd = dhakaToUtc(y, m, d, endHour).getTime();
  const hours: string[] = [];
  for (let h = startHour; h <= endHour; h += hourStep) hours.push(`${String(h).padStart(2, "0")}:00`);

  const visible = events.filter((e) => ms(e.end) > railStart && ms(e.start) < railEnd);
  const placed = layoutTimeRail(visible, railStart, railEnd, now);
  const nowPct = now !== null && now >= railStart && now <= railEnd ? ((now - railStart) / (railEnd - railStart)) * 100 : null;

  const describe = (event: TimeRailEvent, past: boolean, next: boolean) =>
    [
      `${formatTime(event.start)} to ${formatTime(event.end)}`,
      event.kind === "online" ? "online" : event.kind === "in-person" ? "in person" : null,
      event.place,
      past ? "ended" : next ? "next" : null,
    ]
      .filter(Boolean)
      .join(", ");

  return (
    <div ref={outerRef} className={cx("relative min-w-0", className)}>
      <div className="relative max-w-full overflow-x-auto">
        <div className="bb-timerail" role="group" aria-label={`${label}, ${formatShortDate(railStart)}`}>
          <div className="bb-timerail__axis" />
          {nowPct !== null && now !== null && (
            <div className="bb-timerail__now" style={{ left: `${nowPct}%` }}>
              <span className="bb-sr">Now, {formatTime(now)}</span>
            </div>
          )}
          {placed.length === 0 ? (
            <span className="bb-muted absolute top-0 left-0 text-[12px]">{empty}</span>
          ) : (
            <ul className="m-0 list-none p-0">
              {placed.map(({ event, left, width, past, next }) => {
                const Icon = event.icon ?? (event.kind === "online" ? Video : event.kind === "in-person" ? MapPin : undefined);
                const details = describe(event, past, next);
                const style = {
                  left: `${left}%`,
                  width: `${width}%`,
                  gap: 4,
                  opacity: past ? 0.6 : undefined,
                  "--tone": event.tone ?? (past ? "var(--text-label)" : next ? "var(--attention)" : undefined),
                } as CSSProperties;
                const content = (
                  <>
                    {Icon && <Icon className="bb-ico" aria-hidden />}
                    <span className="truncate">{event.title}</span>
                    <span className="bb-sr">, {details}</span>
                  </>
                );
                const tipText = `${event.title}: ${details}`;
                const handlers = {
                  onMouseEnter: (e: { currentTarget: HTMLElement }) => showTip(event.id, tipText, e.currentTarget),
                  onMouseLeave: () => hideTip(event.id),
                  onFocus: (e: { currentTarget: HTMLElement }) => showTip(event.id, tipText, e.currentTarget),
                  onBlur: () => hideTip(event.id),
                  onKeyDown: (e: { key: string }) => {
                    if (e.key === "Escape") setTip(null);
                  },
                };
                return (
                  <li key={event.id}>
                    {onEventSelect ? (
                      <button
                        type="button"
                        className="bb-timerail__event cursor-pointer border-0 text-left"
                        style={style}
                        onClick={() => onEventSelect(event)}
                        {...handlers}
                      >
                        {content}
                      </button>
                    ) : (
                      <span className="bb-timerail__event" style={style} tabIndex={0} {...handlers}>
                        {content}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          <div className="bb-timerail__hours" aria-hidden>
            {hours.map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>
        </div>
      </div>
      {tip && (
        <span
          className="bb-tooltip pointer-events-none z-10 whitespace-nowrap"
          aria-hidden
          style={{ position: "absolute", top: tip.y, left: tip.x, maxWidth: "none" }}
        >
          {tip.text}
        </span>
      )}
    </div>
  );
}
