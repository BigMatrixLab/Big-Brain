import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { MapPin, Video } from "lucide-react";
import { displayDayKey, displayToUtc, formatHour, formatShortDate, formatTime, formatTimeRange } from "@big-brain/shared";
import { cx } from "../lib/cx";
import { FloatingTip } from "../overlays/floating-tip";
import { useIsClient } from "../overlays/dom";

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
  /**
   * Pixels per hour. Set it for a rail wider than its card that scrolls sideways,
   * for example the whole day at 80px an hour. It opens at Now, or the first meeting.
   */
  hourWidth?: number;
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
 * A day of meetings on a horizontal axis with a Now line. Times are in the display time zone.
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
  hourWidth,
  className,
}: TimeRailProps) {
  const now = useClock(nowProp);
  const [tip, setTip] = useState<{ id: string; text: string; el: HTMLElement } | null>(null);
  const outerRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  // What the rail last opened at: nothing yet, a meeting (before the clock is known), or Now.
  const scrolled = useRef<"none" | "event" | "now">("none");

  // A scrolling rail opens at its focus point (Now, else the first meeting). Once.
  // The theme says where in the view it lands (--timerail-focus, a fraction from the left; a third by default):
  // Standard centres it. Near the start or end of the day the scroll stops at the rail's edge, so Now sits off centre there.
  useEffect(() => {
    const scroller = scrollerRef.current;
    const rail = scroller?.firstElementChild as HTMLElement | null | undefined;
    if (!hourWidth || !scroller || !rail || scrolled.current === "now") return;
    const focus = Number(rail.dataset.focus);
    if (Number.isNaN(focus)) return;
    const kind = rail.dataset.focusKind === "now" ? "now" : "event";
    // Open once; open again only when Now becomes known after the rail first opened at a meeting.
    if (scrolled.current === "event" && kind === "event") return;
    const at = parseFloat(getComputedStyle(scroller).getPropertyValue("--timerail-focus"));
    const place = Number.isFinite(at) && at >= 0 && at <= 1 ? at : 1 / 3;
    const max = rail.scrollWidth - scroller.clientWidth;
    scroller.scrollLeft = Math.min(Math.max(0, (focus / 100) * rail.scrollWidth - scroller.clientWidth * place), Math.max(0, max));
    scrolled.current = kind;
  });

  const showTip = (id: string, text: string, target: HTMLElement) => {
    setTip({ id, text, el: target });
  };
  const hideTip = (id: string) => setTip((t) => (t?.id === id ? null : t));

  // Times depend on the viewer's time zone, which the static HTML cannot know: draw after mount.
  const isClient = useIsClient();
  const anchor = isClient ? (day ?? now ?? events[0]?.start ?? null) : null;
  if (anchor === null) return <div className={cx("bb-timerail", className)} aria-busy="true" aria-label={label} />;

  const [y, m, d] = displayDayKey(anchor).split("-").map(Number) as [number, number, number];
  const railStart = displayToUtc(y, m, d, startHour).getTime();
  const railEnd = displayToUtc(y, m, d, endHour).getTime();
  const span = endHour - startHour;
  // A tick every hour; a label every `hourStep` hours, from the first hour.
  const ticks = Array.from({ length: span + 1 }, (_, i) => ({ hour: startHour + i, pct: (i / span) * 100, major: i % hourStep === 0 }));

  const visible = events.filter((e) => ms(e.end) > railStart && ms(e.start) < railEnd);
  const placed = layoutTimeRail(visible, railStart, railEnd, now);
  const nowPct = now !== null && now >= railStart && now <= railEnd ? ((now - railStart) / (railEnd - railStart)) * 100 : null;
  // Standard centres the Now label (about 110px wide) on the line. Near an end of the rail it would be cut off,
  // so is-near-end / is-near-start move it to the inside: left of the line late in the day, right of it early on.
  // FUI keeps its own is-flip rule (label right of the line, flipped past 82%).
  const railPx = hourWidth ? span * hourWidth : null;
  const nowEdge =
    nowPct === null
      ? null
      : railPx
        ? ((100 - nowPct) / 100) * railPx < 64
          ? "end"
          : (nowPct / 100) * railPx < 64
            ? "start"
            : null
        : nowPct > 82
          ? "end"
          : nowPct < 12
            ? "start"
            : null;
  const pastPct = now === null ? 0 : now >= railEnd ? 100 : (nowPct ?? 0);
  const focusPct = nowPct ?? placed.find((p) => !p.past)?.left ?? placed[0]?.left ?? (now === null ? undefined : 0);

  const describe = (event: TimeRailEvent, past: boolean, next: boolean) =>
    [
      formatTimeRange(event.start, event.end),
      event.kind === "online" ? "online" : event.kind === "in-person" ? "in person" : null,
      event.place,
      past ? "ended" : next ? (now !== null && ms(event.start) <= now ? "on now" : "next") : null,
    ]
      .filter(Boolean)
      .join(", ");

  return (
    <div ref={outerRef} className={cx("relative min-w-0", className)}>
      <div ref={scrollerRef} className={cx("relative max-w-full overflow-x-auto overflow-y-hidden", hourWidth ? "bb-timerail-scroll" : null)}>
        <div
          className="bb-timerail"
          role="group"
          aria-label={`${label}, ${formatShortDate(railStart)}`}
          data-focus={focusPct}
          data-focus-kind={nowPct !== null ? "now" : "event"}
          style={hourWidth ? { width: span * hourWidth, minWidth: span * hourWidth } : undefined}
        >
          <div className="bb-timerail__track">
            {ticks.map((t) => (
              <i key={t.hour} className={cx("bb-timerail__tick", t.major && "is-major")} style={{ left: `${t.pct}%` }} aria-hidden />
            ))}
            {pastPct > 0 && <div className="bb-timerail__past" style={{ width: `${pastPct}%` }} aria-hidden />}
            {placed.length === 0 ? (
              <span className="bb-timerail__empty">{empty}</span>
            ) : (
              <ul className="m-0 list-none p-0">
                {placed.map(({ event, left, width, past, next }) => {
                  const Icon = event.icon ?? (event.kind === "online" ? Video : event.kind === "in-person" ? MapPin : undefined);
                  const details = describe(event, past, next);
                  const live = !past && now !== null && ms(event.start) <= now;
                  // Keep short blocks near the end of the day inside the rail (blocks are at least 84px wide).
                  const style = { left: `min(${left}%, calc(100% - 84px))`, width: `max(${width}%, 84px)`, ...(event.tone ? { "--tone": event.tone } : {}) } as CSSProperties;
                  const content = (
                    <>
                      <span className="bb-timerail__when">
                        {Icon && <Icon className="bb-ico" aria-hidden />}
                        {formatTime(event.start)}
                      </span>
                      <span className="bb-timerail__title truncate">{event.title}</span>
                      <span className="bb-sr">, {details}</span>
                    </>
                  );
                  const eventClass = cx("bb-timerail__event", past && "is-past", next && "is-next", live && "is-live");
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
                          className={cx(eventClass, "cursor-pointer border-0 text-left")}
                          style={style}
                          onClick={() => onEventSelect(event)}
                          {...handlers}
                        >
                          {content}
                        </button>
                      ) : (
                        <span className={eventClass} style={style} tabIndex={0} {...handlers}>
                          {content}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {nowPct !== null && now !== null && (
              <div
                className={cx("bb-timerail__now", nowPct > 82 && "is-flip", nowEdge === "end" && "is-near-end", nowEdge === "start" && "is-near-start")}
                style={{ left: `${nowPct}%` }}
              >
                <span className="bb-timerail__nowlabel" aria-hidden>
                  Now {formatTime(now)}
                </span>
                <span className="bb-sr">Now, {formatTime(now)}</span>
              </div>
            )}
          </div>
          <div className="bb-timerail__hours" aria-hidden>
            {ticks
              .filter((t) => t.major)
              .map((t) => (
                <span key={t.hour} className={cx(t.pct === 0 && "is-start", t.pct === 100 && "is-end")} style={{ left: `${t.pct}%` }}>
                  {formatHour(t.hour)}
                </span>
              ))}
          </div>
        </div>
      </div>
      {tip && (
        <FloatingTip anchor={tip.el} ariaHidden className="bb-charttip pointer-events-none">
          {tip.text}
        </FloatingTip>
      )}
    </div>
  );
}
