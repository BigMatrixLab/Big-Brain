import type { LucideIcon } from "lucide-react";
import { AlarmClock, Calendar, CircleCheck, Clock } from "lucide-react";
import { dhakaDayKey, formatShortDate } from "@big-brain/shared";

// Due states for kanban cards and anything else with a due day (dashboards, Home, the card sheet).

type DateInput = Date | string | number;

export type DueState = "upcoming" | "due-soon" | "overdue" | "done";

export interface DueStatus {
  state: DueState;
  /** What the card shows: "Thu 20 Nov", "Due today", "Overdue 2 days", "Done". */
  text: string;
  /** What screen readers hear: "Due soon, Thu 20 Nov". */
  label: string;
}

const DAY_MS = 86_400_000;

/** Due state in words, by calendar day in Dhaka. Within `soonDays` days is "due soon". */
export function dueStatus(
  dueAt: DateInput,
  options: { done?: boolean; now?: DateInput; soonDays?: number } = {},
): DueStatus {
  const { done, now = Date.now(), soonDays = 2 } = options;
  if (done) return { state: "done", text: "Done", label: "Done" };
  const days = Math.round((Date.parse(dhakaDayKey(dueAt)) - Date.parse(dhakaDayKey(now))) / DAY_MS);
  const date = formatShortDate(dueAt);
  if (days < 0) {
    const n = -days;
    const text = `Overdue ${n} ${n === 1 ? "day" : "days"}`;
    return { state: "overdue", text, label: `${text}, was due ${date}` };
  }
  if (days === 0) return { state: "due-soon", text: "Due today", label: "Due today" };
  if (days === 1) return { state: "due-soon", text: "Due tomorrow", label: "Due tomorrow" };
  if (days <= soonDays) return { state: "due-soon", text: date, label: `Due soon, ${date}` };
  return { state: "upcoming", text: date, label: `Due ${date}` };
}

export const DUE_LOOK: Record<DueState, { icon: LucideIcon; className?: string }> = {
  upcoming: { icon: Calendar },
  "due-soon": { icon: Clock, className: "is-due-soon" },
  overdue: { icon: AlarmClock, className: "is-overdue" },
  done: { icon: CircleCheck, className: "is-done" },
};
