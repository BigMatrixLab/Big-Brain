import { useMemo } from "react";
import type { LucideIcon } from "lucide-react";
import { ChevronLeft, ChevronRight, CircleAlert, CircleCheck, CircleDashed, Clock, Pencil } from "lucide-react";
import { logWeekFor, shiftLogWeek } from "@big-brain/shared";
import { cx } from "../../lib/cx";
import { Note } from "../../overlays/alert";
import { Skeleton } from "../../display/loader";
import { logWeekDayStates, logWeekLabel, logWeekNumber, type LogDay, type LogDayState } from "./records-format";

type DateInput = Date | string | number;

export interface WeekRailProps {
  /** Any moment in the week, usually its Sunday as "2026-11-15". The week is always Sunday to Thursday, Dhaka. */
  week: DateInput;
  /** Dhaka day keys ("2026-11-16") that have at least one line. */
  loggedDays?: readonly string[];
  /** The week's log is submitted, on time or late. Hides the deadline. */
  submitted?: boolean;
  /** "Now" for today and the deadline. Defaults to the current time. */
  now?: DateInput;
  /** Makes each day a button that jumps to that day's lines. */
  onSelectDay?: (dayKey: string) => void;
  /** Shows previous and next week buttons. */
  onPreviousWeek?: () => void;
  onNextWeek?: () => void;
  /** Next is disabled by default for this week and later: future weeks cannot be logged yet. */
  nextDisabled?: boolean;
  previousDisabled?: boolean;
  /** Skeleton days while the week loads. */
  loading?: boolean;
  /** The line under the rail with the week number and deadline. Default true. */
  showNote?: boolean;
  className?: string;
}

const DAY_ICON: Record<LogDayState, LucideIcon> = {
  logged: CircleCheck,
  today: Pencil,
  future: CircleDashed,
  empty: CircleDashed,
  missing: CircleAlert,
};

const DAY_WORD: Record<LogDayState, string> = {
  logged: "has lines",
  today: "today",
  future: "not yet",
  empty: "no lines",
  missing: "missing",
};

function dayIcon(day: LogDay): LucideIcon {
  if (day.isDeadline && day.state === "future") return Clock;
  return DAY_ICON[day.state];
}

function daySummary(day: LogDay): string {
  const words = [DAY_WORD[day.state]];
  if (day.isDeadline) words.push("due 11:59 PM Dhaka time");
  return `, ${words.join(", ")}`;
}

/**
 * The Log Book week, Sunday to Thursday in Dhaka, with today and the Thursday deadline.
 * Spec: design/components/standard/WeekRail.
 */
export function WeekRail({
  week: weekInput,
  loggedDays,
  submitted = false,
  now,
  onSelectDay,
  onPreviousWeek,
  onNextWeek,
  nextDisabled,
  previousDisabled,
  loading = false,
  showNote = true,
  className,
}: WeekRailProps) {
  const nowValue = now ?? Date.now();
  const week = useMemo(() => logWeekFor(weekInput), [weekInput]);
  const days = useMemo(
    () => logWeekDayStates(week, { now: nowValue, loggedDays, submitted }),
    [week, nowValue, loggedDays, submitted],
  );
  const nowMs = (nowValue instanceof Date ? nowValue : new Date(nowValue)).getTime();
  const isCurrentOrLater = nowMs <= week.end.getTime();
  const isCurrent = nowMs >= week.start.getTime() && nowMs <= week.end.getTime();
  const weekOver = nowMs > week.end.getTime();
  const label = logWeekLabel(week);
  const hasNav = Boolean(onPreviousWeek || onNextWeek);
  const previousNumber = logWeekNumber(shiftLogWeek(week, -1));
  const nextNumber = logWeekNumber(shiftLogWeek(week, 1));

  const note = submitted
    ? "Submitted · Dhaka time"
    : weekOver
      ? "Not submitted · You can still fill it in; it will be marked Late"
      : "Due Thu 11:59 PM, Dhaka · Reminder email Friday 10 AM if not submitted";

  return (
    <div className={cx("flex min-w-0 flex-col gap-2.5", className)}>
      {hasNav && (
        // A labelled navigator: each side names the week it goes to, so the
        // way to another week is obvious. Looks: .bb-weeknav.
        <div className="bb-weeknav">
          <button
            type="button"
            className="bb-weeknav__step bb-weeknav__step--prev"
            aria-label={`Previous week, week ${previousNumber}`}
            onClick={onPreviousWeek}
            disabled={previousDisabled || !onPreviousWeek}
          >
            <span aria-hidden className="bb-weeknav__arrow">
              <ChevronLeft className="bb-ico" aria-hidden />
            </span>
            <span className="bb-weeknav__text">
              <span className="bb-weeknav__dir">Previous</span>
              <span className="bb-weeknav__wk">Week {previousNumber}</span>
            </span>
          </button>
          <span className="bb-weeknav__now" aria-live="polite">
            <span className="bb-weeknav__title">
              Week {logWeekNumber(week)}
              {isCurrent ? <span className="bb-weeknav__badge">This week</span> : null}
            </span>
            <span className="bb-weeknav__dates">{label}</span>
          </span>
          <button
            type="button"
            className="bb-weeknav__step bb-weeknav__step--next"
            aria-label={`Next week, week ${nextNumber}`}
            onClick={onNextWeek}
            disabled={(nextDisabled ?? isCurrentOrLater) || !onNextWeek}
          >
            <span className="bb-weeknav__text">
              <span className="bb-weeknav__dir">{isCurrentOrLater ? "Not open yet" : "Next"}</span>
              <span className="bb-weeknav__wk">Week {nextNumber}</span>
            </span>
            <span aria-hidden className="bb-weeknav__arrow">
              <ChevronRight className="bb-ico" aria-hidden />
            </span>
          </button>
        </div>
      )}      {loading ? (
        <div className="bb-weekrail w-full min-w-0" role="status" aria-busy="true" aria-label="Loading week">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} shape="block" height={54} className="rounded-control" />
          ))}
        </div>
      ) : (
        <ol className="bb-weekrail m-0 w-full min-w-0 list-none p-0" aria-label={`Log Book week, ${label}`}>
          {days.map((day) => {
            const Icon = dayIcon(day);
            const dayClass = cx(
              "bb-weekrail__day w-full fui:uppercase",
              // Theme gaps: FUI's today day is not filled, so its icon needs the accent; Thursday's
              // indigo "Due" is unreadable on Standard's amber today fill.
              day.isToday && "fui:[&_.bb-ico]:text-accent",
              day.isToday && day.isDeadline && "standard:[&_small]:text-on-accent",
              day.state === "logged" && "is-logged",
              day.isToday && "is-today",
              day.isDeadline && "is-deadline",
              // Theme gap: no missing state on the rail yet; the icon and word carry it.
              day.state === "missing" && "is-missing [&_.bb-ico]:text-danger",
            );
            const content = (
              <>
                <Icon className="bb-ico" aria-hidden />
                {day.weekday}
                {/* Number and unit in their own spans, so narrow tiles can put the unit on its own line. */}
                <small>
                  {day.isDeadline ? (
                    <>
                      <span className="bb-weekrail__unit">Due </span>
                      <span className="bb-weekrail__num">11:59 PM</span>
                    </>
                  ) : (
                    <>
                      <span className="bb-weekrail__num">{day.date.split(" ")[0]}</span>
                      <span className="bb-weekrail__unit"> {day.date.split(" ").slice(1).join(" ")}</span>
                    </>
                  )}
                </small>
                <span className="bb-sr">
                  {day.isDeadline ? ` ${day.date}` : ""}
                  {daySummary(day)}
                </span>
              </>
            );
            return (
              <li key={day.key} className="flex min-w-0">
                {onSelectDay ? (
                  <button
                    type="button"
                    className={cx(dayClass, "cursor-pointer focus-visible:shadow-focus focus-visible:outline-none")}
                    aria-current={day.isToday ? "date" : undefined}
                    onClick={() => onSelectDay(day.key)}
                  >
                    {content}
                  </button>
                ) : (
                  <div className={dayClass} aria-current={day.isToday ? "date" : undefined}>
                    {content}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {showNote && !loading && (
        <Note className="bb-weekrail__note" icon={submitted ? CircleCheck : weekOver ? CircleAlert : Clock} tone={!submitted && weekOver ? "attention" : undefined}>
          Week {logWeekNumber(week)} · {note}
        </Note>
      )}
    </div>
  );
}
