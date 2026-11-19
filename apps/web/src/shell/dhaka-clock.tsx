"use client";

import { useEffect, useState } from "react";
import { Calendar, Clock } from "lucide-react";
import { formatDate, formatShortDate, formatTime, timeZoneLabel } from "@big-brain/shared";
import { cx } from "@big-brain/ui";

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

/**
 * Date and time in the sidebar, above the profile, in the person's own time
 * zone: "Thu 19 Nov 2026" and "1:04 PM Dhaka", or the zone's short name
 * ("GMT+1") outside Dhaka time. The rail shows the time only.
 */
export function SidebarClock({ compact, className }: { compact?: boolean; className?: string }) {
  const now = useMinuteClock();
  const classes = cx("bb-sidebar__clock", compact && "bb-sidebar__clock--compact", className);
  if (!now) return <div className={classes} aria-hidden />;
  const time = formatTime(now);
  const zone = timeZoneLabel(now);
  const date = formatDate(now);
  return (
    <div className={classes} title={compact ? `${formatShortDate(now)}, ${time} ${zone} time` : undefined}>
      <span className="bb-sr">
        {zone} time: {date}, {time}
      </span>
      {compact ? null : (
        <span className="bb-sidebar__clock-row" aria-hidden>
          <Calendar className="bb-ico" aria-hidden />
          <time dateTime={now.toISOString().slice(0, 10)}>{date}</time>
        </span>
      )}
      <span className="bb-sidebar__clock-row" aria-hidden>
        <Clock className="bb-ico" aria-hidden />
        <time dateTime={now.toISOString()}>
          <b>{time}</b>
          {compact ? null : <small> {zone}</small>}
        </time>
      </span>
    </div>
  );
}
