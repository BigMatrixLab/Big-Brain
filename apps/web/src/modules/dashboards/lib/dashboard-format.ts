import type {
  DashboardLogBookCounts,
  DashboardMeeting,
  EntityId,
  HomeLogBookState,
  LogBookWeek,
} from "@big-brain/types";
import { dhakaDayKey, formatShortDate, formatTime, logWeekNumber } from "@big-brain/shared";

const DAY_MS = 86_400_000;

export const ENTITY_NAME: Record<EntityId, string> = { solutions: "Solutions", lab: "Lab" };

/** "Solutions", "Lab", or "Solutions and Lab" for a company-wide item. */
export function entityNames(ids: readonly EntityId[]): string {
  const names = (["solutions", "lab"] as const).filter((id) => ids.includes(id)).map((id) => ENTITY_NAME[id]);
  return names.join(" and ");
}

export interface DayGroup<T> {
  key: string;
  /** "Today", "Tomorrow" or "Sun 22 Nov". */
  label: string;
  items: T[];
}

/** Meetings (already in time order) grouped by their Dhaka day. */
export function groupMeetingsByDay<T extends Pick<DashboardMeeting, "start">>(meetings: readonly T[], now: Date | number = Date.now()): DayGroup<T>[] {
  const today = dhakaDayKey(now);
  const tomorrow = dhakaDayKey(new Date(now).getTime() + DAY_MS);
  const groups: DayGroup<T>[] = [];
  for (const meeting of meetings) {
    const key = dhakaDayKey(meeting.start);
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      const label = key === today ? "Today" : key === tomorrow ? "Tomorrow" : formatShortDate(meeting.start);
      group = { key, label, items: [] };
      groups.push(group);
    }
    group.items.push(meeting);
  }
  return groups;
}

/** "11:00 to 11:45", Dhaka time. */
export function meetingTimeRange(meeting: Pick<DashboardMeeting, "start" | "end">): string {
  return `${formatTime(meeting.start)} to ${formatTime(meeting.end)}`;
}

/** True once the meeting has ended. */
export function meetingEnded(meeting: Pick<DashboardMeeting, "end">, now: Date | number = Date.now()): boolean {
  return Date.parse(meeting.end) <= new Date(now).getTime();
}

export interface LogBookAction {
  /** The status word next to the rail. */
  word: string;
  /** The button: verb plus noun. */
  label: string;
  /** The page's one Solid button, unless the week is already submitted. */
  solid: boolean;
}

/** What Home's Log Book panel says and offers for this week's state. */
export function logBookAction(state: HomeLogBookState): LogBookAction {
  switch (state) {
    case "not_started":
      return { word: "Not started", label: "Write this week's log", solid: true };
    case "draft":
      return { word: "Draft", label: "Continue your log", solid: true };
    case "submitted":
      return { word: "Submitted", label: "Edit your log", solid: false };
  }
}

/** "Week 43 and week 46", "Week 46". */
export function missingWeeksText(weeks: readonly Pick<LogBookWeek, "weekId">[]): string {
  const numbers = weeks.map((w) => logWeekNumber(w.weekId));
  if (numbers.length === 0) return "";
  if (numbers.length === 1) return `Week ${numbers[0]}`;
  return `Weeks ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
}

/** "1 late, 2 missing" for a past week; empty when everyone was on time. */
export function lateMissingText(counts: Pick<DashboardLogBookCounts, "late" | "missing">): string {
  return [counts.late > 0 && `${counts.late} late`, counts.missing > 0 && `${counts.missing} missing`].filter(Boolean).join(", ");
}

/** Matrix column heads: "W47". */
export function matrixWeeks(weeks: readonly LogBookWeek[]): { id: string; label: string; start: string }[] {
  return weeks.map((week) => ({ id: week.weekId, label: `W${logWeekNumber(week.weekId)}`, start: week.start }));
}

/** Rounds a share to a whole percent, 0 to 100. */
export function percent(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part / whole) * 100)));
}

/** "1 card", "3 cards". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
