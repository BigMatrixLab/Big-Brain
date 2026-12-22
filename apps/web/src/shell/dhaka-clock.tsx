"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { Calendar } from "lucide-react";
import { displayHour, formatDate, formatShortDate, formatTime, timeZoneLabel } from "@big-brain/shared";
import { cx, RollingNumber } from "@big-brain/ui";

/** Current time, updated at the start of each minute. Null until mounted, so the static HTML matches. */
function useMinuteClock(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    let timer: number;
    const tick = () => {
      const date = new Date();
      setNow(date);
      timer = window.setTimeout(tick, 60_000 - (date.getTime() % 60_000) + 50);
    };
    tick();
    return () => window.clearTimeout(timer);
  }, []);
  return now;
}

/** "7:05 PM" as the clock face and the AM/PM part. */
function splitTime(text: string): { face: string; period: string } {
  const m = /^(.*?)\s*(AM|PM)$/i.exec(text);
  return m ? { face: m[1] ?? text, period: (m[2] ?? "").toUpperCase() } : { face: text, period: "" };
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);

/**
 * Date and time in the sidebar, above the profile, in the person's own time
 * zone. Full: the time as a large readout with AM/PM and the zone ("CET",
 * "Dhaka"), the date under it, and a 24-cell strip of the day (hours gone
 * filled, the current one lit). The rail shows the time, AM/PM and a thin
 * bar of the day. Everything visible is decorative; one line is read out.
 */
export function SidebarClock({ compact, className }: { compact?: boolean; className?: string }) {
  const now = useMinuteClock();
  const classes = cx("bb-sidebar__clock", compact && "bb-sidebar__clock--compact", className);
  if (!now) return <div className={classes} aria-hidden />;
  // The zone has its own place on the clock, so the time itself is bare.
  const time = formatTime(now, { zone: false });
  const { face, period } = splitTime(time);
  const zone = timeZoneLabel(now);
  const date = formatDate(now);
  const hour = displayHour(now);
  const dayPart = { "--bb-day": `${Math.round(((hour * 60 + now.getMinutes()) / 1440) * 1000) / 10}%` } as CSSProperties;

  if (compact) {
    return (
      <div className={classes} title={`${formatShortDate(now)}, ${time} ${zone} time`} style={dayPart}>
        <span className="bb-sr">
          {zone} time: {date}, {time}
        </span>
        <time dateTime={now.toISOString()} className="bb-clock__face" aria-hidden>
<RollingNumber value={face} />
        </time>
        <span className="bb-clock__period" aria-hidden>
          {period}
        </span>
        <span className="bb-clock__bar" aria-hidden />
      </div>
    );
  }

  return (
    <div className={classes} style={dayPart}>
      <span className="bb-sr">
        {zone} time: {date}, {time}
      </span>
      <span className="bb-clock__main" aria-hidden>
        <time dateTime={now.toISOString()} className="bb-clock__face">
<RollingNumber value={face} />
        </time>
        <span className="bb-clock__period">{period}</span>
        <span className="bb-clock__zone">{zone}</span>
      </span>
      <span className="bb-clock__date" aria-hidden>
        <Calendar className="bb-ico" aria-hidden />
        <time dateTime={now.toISOString().slice(0, 10)}>{date}</time>
      </span>
      <span className="bb-clock__day" aria-hidden>
        {HOURS.map((h) => (
          <i key={h} className={h < hour ? "is-past" : h === hour ? "is-now" : undefined} />
        ))}
      </span>
    </div>
  );
}
