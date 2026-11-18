import { logWeekFor } from "@big-brain/shared";
import type { LogBookStatus } from "@big-brain/types";
import { logWeekNumber, logWeekRange, type StatusName } from "@big-brain/ui";

function weekOf(weekId: string) {
  // Noon Dhaka on the Sunday, so the week never slips by a day.
  return logWeekFor(`${weekId}T12:00:00+06:00`);
}

/** "Week 47". Uses the same numbering as the WeekRail and LogEntry. */
export function weekName(weekId: string): string {
  return `Week ${logWeekNumber(weekOf(weekId))}`;
}

/** "W47", for the grid's column heads. */
export function weekShortName(weekId: string): string {
  return `W${logWeekNumber(weekOf(weekId))}`;
}

/** "15 to 19 Nov". */
export function weekRange(weekId: string): string {
  return logWeekRange(weekOf(weekId));
}

/** The StatusTag for a week. Exempt has no tag of its own. */
export const STATUS_TAG: Record<Exclude<LogBookStatus, "exempt">, StatusName> = {
  draft: "draft",
  submitted: "submitted",
  late: "late",
  missing: "missing",
};

/** "Nadia Karim's Log Book". */
export function logBookOf(name: string): string {
  return `${name}'s Log Book`;
}

/** "1 line", "4 lines". */
export function countLines(count: number): string {
  return `${count} ${count === 1 ? "line" : "lines"}`;
}

/** "1 week", "3 weeks". */
export function countWeeks(count: number): string {
  return `${count} ${count === 1 ? "week" : "weeks"}`;
}

/** "1 person", "3 people". */
export function countPeople(count: number): string {
  return `${count} ${count === 1 ? "person" : "people"}`;
}
