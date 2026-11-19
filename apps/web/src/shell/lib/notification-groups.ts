import { displayDayKey, formatDate, formatShortDate } from "@big-brain/shared";

const DAY_MS = 86_400_000;

export interface DayGroup<T> {
  key: string;
  /** "Today", "Yesterday", "Mon 16 Nov", or a full date for other years. */
  label: string;
  items: T[];
}

/** Groups items (already newest first) by their Dhaka calendar day. */
export function groupByDay<T extends { createdAt: string }>(items: T[], now: Date | number = Date.now()): DayGroup<T>[] {
  const today = displayDayKey(now);
  const yesterday = displayDayKey(new Date(now).getTime() - DAY_MS);
  const thisYear = today.slice(0, 4);
  const groups: DayGroup<T>[] = [];
  for (const item of items) {
    const key = displayDayKey(item.createdAt);
    let group = groups[groups.length - 1];
    if (!group || group.key !== key) {
      const label =
        key === today
          ? "Today"
          : key === yesterday
            ? "Yesterday"
            : key.startsWith(thisYear)
              ? formatShortDate(item.createdAt)
              : formatDate(item.createdAt);
      group = { key, label, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

/** Splits "Nadia Karim mentioned you" into the actor's name and the rest, so the name can be bold. */
export function splitActor(title: string, actorName: string | undefined): { actor: string | null; rest: string } {
  if (actorName && title.startsWith(actorName)) return { actor: actorName, rest: title.slice(actorName.length) };
  return { actor: null, rest: title };
}
