"use client";

import Link from "next/link";
import { CircleAlert, CircleCheck, CircleDashed } from "lucide-react";
import type { HomeLogBook } from "@big-brain/types";
import { dhakaDayKey, formatDate, formatTime, logWeekFor, timeZoneLabel } from "@big-brain/shared";
import { cx, logWeekDayStates, logWeekNumber } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { splitTime, useMinuteClock } from "./dhaka-clock";
import { useNavData } from "./nav-data";

interface WeekDay {
  key: string;
  letter: string;
  logged: boolean;
  missed: boolean;
  today: boolean;
}

/** The five Log Book days with what each one shows on the card. */
function weekDays(log: HomeLogBook, now: Date): WeekDay[] {
  const todayKey = dhakaDayKey(now);
  const logged = new Set(log.loggedDays);
  return logWeekDayStates(logWeekFor(log.week.weekId), { now, loggedDays: log.loggedDays, submitted: log.state === "submitted" }).map((day) => ({
    key: day.key,
    letter: day.weekday.charAt(0),
    logged: logged.has(day.key),
    missed: !logged.has(day.key) && day.key < todayKey && log.state !== "submitted",
    today: day.isToday,
  }));
}

/**
 * Standard's panel foot: the time in the person's zone (Dhaka for most), the
 * date and this Log Book week as five bars (logged in ink, missed hatched red,
 * today ringed), linking to the Log Book. The CEO is exempt and sees the clock only.
 */
export function WeekCard() {
  const now = useMinuteClock();
  const { log } = useNavData();
  if (!now) return <div className="bb-weekcard bb-weekcard--empty" aria-hidden />;

  const { face, period } = splitTime(formatTime(now));
  const zone = timeZoneLabel(now);
  const date = formatDate(now);
  const clock = (
    <>
      <span className="bb-weekcard__time" aria-hidden>
        <b>{face}</b>
        <small>{period}</small>
        <span className="bb-weekcard__zone">{zone}</span>
      </span>
      <span className="bb-weekcard__date" aria-hidden>
        {date}
      </span>
    </>
  );

  if (!log) {
    return (
      <div className="bb-weekcard">
        <span className="bb-sr">
          {zone} time: {date}, {face} {period}
        </span>
        {clock}
      </div>
    );
  }

  const days = weekDays(log, now);
  const loggedCount = days.filter((d) => d.logged).length;
  const missedCount = days.filter((d) => d.missed).length;
  const week = logWeekNumber(logWeekFor(log.week.weekId));
  const submitted = log.state === "submitted";
  const statusWord = submitted ? "Submitted" : missedCount > 0 ? `${missedCount} missing` : "Not submitted";
  const label = `Log Book week ${week}: ${loggedCount} of 5 days logged, ${statusWord.toLowerCase()}. ${zone} ${face} ${period}, ${date}.`;

  return (
    <Link href={routes.logBook} className="bb-weekcard" aria-label={label}>
      {clock}
      <ul className="bb-weekcard__days" aria-hidden>
        {days.map((day) => (
          <li key={day.key} className={cx("bb-weekcard__day", day.logged && "is-logged", day.missed && "is-missed", day.today && "is-today")}>
            <i />
            {day.letter}
          </li>
        ))}
      </ul>
      <span className="bb-weekcard__status" aria-hidden>
        <b>
          Week {week} · {loggedCount} of 5
        </b>
        <span className={cx("bb-weekcard__state", submitted ? "is-ok" : missedCount > 0 && "is-late")}>
          {submitted ? <CircleCheck className="bb-ico" aria-hidden /> : missedCount > 0 ? <CircleAlert className="bb-ico" aria-hidden /> : <CircleDashed className="bb-ico" aria-hidden />}
          {statusWord}
        </span>
      </span>
    </Link>
  );
}
