import type { LeaveAvailability } from "@big-brain/types";
import { formatDayKey } from "@big-brain/shared";

/** A person a form is about to save, by id and name. */
export interface LeaveWarningPerson {
  id: string;
  name: string;
}

/** "Thu 3 Dec 2026", or "Thu 3 Dec 2026 and Fri 4 Dec 2026" for several days. */
function dayList(days: readonly string[]): string {
  const labels = days.map(formatDayKey);
  if (labels.length <= 1) return labels[0] ?? "";
  return `${labels.slice(0, -1).join(", ")} and ${labels[labels.length - 1]}`;
}

/**
 * One calm line per person to warn about, in the order of `people`: "Nadia Karim is on leave on Thu 3 Dec 2026."
 * then "Jamal Uddin is deactivated." Leave lines are left out when `showLeave` is false (no day chosen yet).
 * Only people in `people` get a line, so ids asked about for another reason stay quiet.
 */
export function leaveWarningLines(
  availability: Pick<LeaveAvailability, "onLeave" | "inactive">,
  people: readonly LeaveWarningPerson[],
  options: { showLeave: boolean },
): string[] {
  const lines: string[] = [];
  if (options.showLeave) {
    for (const person of people) {
      const off = availability.onLeave.find((o) => o.userId === person.id);
      if (off && off.days.length > 0) lines.push(`${person.name} is on leave on ${dayList(off.days)}.`);
    }
  }
  for (const person of people) {
    if (availability.inactive.includes(person.id)) lines.push(`${person.name} is deactivated.`);
  }
  return lines;
}
