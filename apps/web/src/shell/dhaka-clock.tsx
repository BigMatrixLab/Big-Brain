"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";
import { formatShortDate, formatTime } from "@big-brain/shared";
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
 * "10:42 Wed 18 Nov · Dhaka" in the toolbar. Deadlines (Log Book Thursday,
 * Friday reminder) use Dhaka time, so it is always shown in Dhaka time.
 */
export function DhakaClock({ className }: { className?: string }) {
  const now = useMinuteClock();
  if (!now) return <span className={cx("bb-statusbar__clock inline-block w-32", className)} aria-hidden />;
  const time = formatTime(now);
  const date = formatShortDate(now);
  return (
    <span className={cx("bb-statusbar__clock inline-flex items-center gap-1.5 whitespace-nowrap", className)}>
      <Clock className="bb-ico size-4 text-text-muted" aria-hidden />
      <time dateTime={now.toISOString()} aria-hidden>
        {time}
        <small className="ml-1">{date} · Dhaka</small>
      </time>
      <span className="bb-sr">
        Dhaka time: {date}, {time}
      </span>
    </span>
  );
}
