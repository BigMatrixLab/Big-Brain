import type { MeetingRecurrence } from "@big-brain/types";
import { formatShortDate, formatShortDayKey } from "@big-brain/shared";

/*
 * Repeating meetings in the form and in words. The API stores a rule
 * (frequency, interval, until or count); the form offers the plan's choices:
 * does not repeat, daily, weekly, monthly or custom (every N days or weeks,
 * ending on a date or after a number of meetings).
 */

export type RepeatChoice = "none" | "daily" | "weekly" | "monthly" | "custom";
export type RepeatEnd = "never" | "on" | "after";

export interface RepeatDraft {
  repeat: RepeatChoice;
  /** Custom only: every N days or weeks, as typed. */
  every: string;
  unit: "day" | "week";
  ends: RepeatEnd;
  /** "YYYY-MM-DD" in Dhaka. */
  until: string;
  /** Number of meetings, as typed. */
  count: string;
}

export const NO_REPEAT: RepeatDraft = { repeat: "none", every: "2", unit: "week", ends: "never", until: "", count: "" };

const weekdayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", weekday: "long" });
const dayFmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "numeric" });

/** "Sunday" in Dhaka time. */
export function dhakaWeekdayName(at: string | number | Date): string {
  return weekdayFmt.format(new Date(at));
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/**
 * "Weekly on Sunday", "Every 2 weeks on Sunday, until Thu 31 Dec",
 * "Monthly on day 23, 6 times". `start` is the series' first meeting.
 */
export function describeRecurrence(rule: MeetingRecurrence, start: string | number | Date): string {
  const n = rule.interval;
  let base: string;
  if (rule.frequency === "daily") base = n === 1 ? "Daily" : `Every ${n} days`;
  else if (rule.frequency === "weekly") base = `${n === 1 ? "Weekly" : `Every ${n} weeks`} on ${dhakaWeekdayName(start)}`;
  else base = `${n === 1 ? "Monthly" : `Every ${n} months`} on day ${dayFmt.format(new Date(start))}`;
  if (rule.until) return `${base}, until ${formatShortDayKey(rule.until)}`;
  if (rule.count) return `${base}, ${plural(rule.count, "time")}`;
  return base;
}

/** The form's choices for an existing rule. */
export function repeatDraftFrom(rule: MeetingRecurrence | null): RepeatDraft {
  if (!rule) return { ...NO_REPEAT };
  const custom = rule.interval > 1 && rule.frequency !== "monthly";
  return {
    repeat: custom ? "custom" : rule.frequency,
    every: String(custom ? rule.interval : 2),
    unit: rule.frequency === "daily" ? "day" : "week",
    ends: rule.until ? "on" : rule.count ? "after" : "never",
    until: rule.until ?? "",
    count: rule.count ? String(rule.count) : "",
  };
}

function wholeNumber(text: string): number | null {
  return /^\d+$/.test(text.trim()) ? Number(text.trim()) : null;
}

export type RepeatField = "repeatEvery" | "repeatUntil" | "repeatCount";

/** One repeat field's problem, phrased as how to fix it. `firstDay` is the meeting's date. */
export function validateRepeatField(field: RepeatField, draft: RepeatDraft, firstDay: string): string | undefined {
  if (draft.repeat === "none") return undefined;
  switch (field) {
    case "repeatEvery": {
      if (draft.repeat !== "custom") return undefined;
      const n = wholeNumber(draft.every);
      return n !== null && n >= 1 && n <= 52 ? undefined : `Enter a number of ${draft.unit}s from 1 to 52.`;
    }
    case "repeatUntil":
      if (draft.ends !== "on") return undefined;
      if (!draft.until) return "Choose the date of the last meeting.";
      return firstDay && draft.until <= firstDay ? "Choose an end date after the first meeting." : undefined;
    case "repeatCount": {
      if (draft.ends !== "after") return undefined;
      const n = wholeNumber(draft.count);
      return n !== null && n >= 2 && n <= 200 ? undefined : "Enter a number of meetings from 2 to 200.";
    }
  }
}

/** The custom choice must end; the plan asks for an end date or a count. */
export function repeatEndProblem(draft: RepeatDraft): string | undefined {
  return draft.repeat === "custom" && draft.ends === "never" ? "Choose when a custom repeat ends." : undefined;
}

/** The API rule for a valid draft, or null when it does not repeat. */
export function repeatDraftToRule(draft: RepeatDraft): MeetingRecurrence | null {
  if (draft.repeat === "none") return null;
  const frequency = draft.repeat === "custom" ? (draft.unit === "day" ? "daily" : "weekly") : draft.repeat;
  return {
    frequency,
    interval: draft.repeat === "custom" ? (wholeNumber(draft.every) ?? 1) : 1,
    until: draft.ends === "on" ? draft.until : null,
    count: draft.ends === "after" ? wholeNumber(draft.count) : null,
  };
}
