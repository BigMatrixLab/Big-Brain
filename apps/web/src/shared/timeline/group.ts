import { displayDayKey } from "@big-brain/shared";

/** Splits a newest-first list into Dhaka days ("2026-12-03"), keeping the order. */
export function groupEventsByDay<T extends { at: string }>(events: readonly T[]): { day: string; items: T[] }[] {
  const groups: { day: string; items: T[] }[] = [];
  for (const event of events) {
    const day = displayDayKey(event.at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(event);
    else groups.push({ day, items: [event] });
  }
  return groups;
}
