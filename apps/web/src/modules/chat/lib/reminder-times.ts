import { dhakaDayKey, dhakaToUtc } from "@big-brain/shared";

export type ReminderPick = "20m" | "1h" | "3h" | "tomorrow" | "custom";

export const REMINDER_PICKS: readonly { id: ReminderPick; label: string }[] = [
  { id: "20m", label: "In 20 minutes" },
  { id: "1h", label: "In 1 hour" },
  { id: "3h", label: "In 3 hours" },
  { id: "tomorrow", label: "Tomorrow at 9:00 AM" },
  { id: "custom", label: "Pick a date and time" },
];

const MINUTE = 60_000;

/** The instant a quick pick means, as an ISO time. Tomorrow is 9:00 in Dhaka. Null for "custom". */
export function reminderTime(pick: Exclude<ReminderPick, "custom">, now: number): string {
  if (pick === "20m") return new Date(now + 20 * MINUTE).toISOString();
  if (pick === "1h") return new Date(now + 60 * MINUTE).toISOString();
  if (pick === "3h") return new Date(now + 180 * MINUTE).toISOString();
  const [y, m, d] = dhakaDayKey(now + 24 * 60 * MINUTE).split("-").map(Number) as [number, number, number];
  return dhakaToUtc(y, m, d, 9).toISOString();
}

/** A Dhaka date ("2026-11-20") and time ("15:30") as an ISO instant, or null when either is missing or invalid. */
export function customReminderTime(day: string, time: string): string | null {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  if (!d || !t) return null;
  return dhakaToUtc(Number(d[1]), Number(d[2]), Number(d[3]), Number(t[1]), Number(t[2])).toISOString();
}

/** Why a time cannot be used, in one sentence that says how to fix it. Null when it is fine. */
export function reminderProblem(iso: string | null, now: number): string | null {
  if (!iso) return "Choose a date and a time.";
  const at = Date.parse(iso);
  if (at < now + MINUTE) return "Choose a time at least a minute from now.";
  if (at > now + 365 * 24 * 60 * MINUTE) return "Choose a time within a year.";
  return null;
}
