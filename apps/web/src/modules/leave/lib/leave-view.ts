import type { Holiday, LeaveBalance, LeaveCalendarEntry, LeavePart, LeaveRequest, LeaveStatus } from "@big-brain/types";
import { addDayKeys, dayKeyWeekday, eachDayKey, formatDayKey, isWorkingDay, leaveDaysLabel } from "@big-brain/shared";

/** Pure helpers for the Leave screens: day grids, drafts, labels. Days are Dhaka day keys, amounts integer half days. */

export type LeaveTab = "mine" | "calendar" | "requests" | "settings";
export const SUPERADMIN_TABS: readonly LeaveTab[] = ["requests", "settings"];

export const PART_LABEL: Record<LeavePart, string> = { full: "Full day", am: "Morning", pm: "Afternoon" };

export const STATUS_WORD: Record<LeaveStatus, string> = {
  pending: "Pending",
  approved: "Approved",
  declined: "Declined",
  withdrawn: "Withdrawn",
  cancelled: "Cancelled",
};

/** "Thu 20 Nov 2026", "Thu 20 Nov 2026 to Fri 21 Nov 2026", or "Thu 20 Nov 2026, morning". */
export function rangeLabel(start: string, end: string, part: LeavePart = "full"): string {
  if (start !== end) return `${formatDayKey(start)} to ${formatDayKey(end)}`;
  return part === "full" ? formatDayKey(start) : `${formatDayKey(start)}, ${PART_LABEL[part].toLowerCase()}`;
}

/** "Casual, 2 days". */
export function requestSummary(r: Pick<LeaveRequest, "type" | "halfDays">): string {
  return `${r.type.name}, ${leaveDaysLabel(r.halfDays)}`;
}

/** The headline of a balance card: "8 days" or "No limit". */
export function leftLabel(b: Pick<LeaveBalance, "leftHalfDays">): string {
  return b.leftHalfDays === null ? "No limit" : leaveDaysLabel(Math.max(0, b.leftHalfDays));
}

/** "2 days used, 1 day pending". */
export function usedLabel(b: Pick<LeaveBalance, "usedHalfDays" | "pendingHalfDays">): string {
  const used = `${leaveDaysLabel(b.usedHalfDays)} used`;
  return b.pendingHalfDays > 0 ? `${used}, ${leaveDaysLabel(b.pendingHalfDays)} pending` : used;
}

/** Percent of the allowance used (approved), for the card's bar. Undefined when there is no limit. */
export function usedPercent(b: Pick<LeaveBalance, "yearlyHalfDays" | "adjustmentHalfDays" | "usedHalfDays">): number | undefined {
  if (b.yearlyHalfDays === null) return undefined;
  const total = b.yearlyHalfDays + b.adjustmentHalfDays;
  if (total <= 0) return 100;
  return Math.min(100, Math.round((b.usedHalfDays / total) * 100));
}

// ---------- Month grid ----------

/** "2026-11" for a day key. */
export const monthOfDay = (day: string): string => day.slice(0, 7);

export function isMonthKey(value: string | null): value is string {
  return value !== null && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

/** The month `by` months after (or before) `month`. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const index = y * 12 + (m - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "November 2026". */
export function monthTitle(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${MONTHS[m - 1]} ${y}`;
}

/** Weeks (Sunday to Saturday) that cover the month, with the spill-over days of the neighbouring months. */
export function monthGrid(month: string): string[][] {
  const first = `${month}-01`;
  const gridStart = addDayKeys(first, -dayKeyWeekday(first));
  const last = addDayKeys(`${shiftMonth(month, 1)}-01`, -1);
  const gridEnd = addDayKeys(last, 6 - dayKeyWeekday(last));
  const days = eachDayKey(gridStart, gridEnd);
  const weeks: string[][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  return weeks;
}

/** The first and last day a month's grid shows, for one calendar request. */
export function gridRange(month: string): { from: string; to: string } {
  const weeks = monthGrid(month);
  return { from: weeks[0]![0]!, to: weeks[weeks.length - 1]![6]! };
}

export type DayKind = "work" | "weekend" | "holiday";

export function dayKind(day: string, holidays: ReadonlyMap<string, Holiday>): DayKind {
  if (holidays.has(day)) return "holiday";
  return isWorkingDay(day) ? "work" : "weekend";
}

/** Entries that fall on `day`. Nobody shows on a weekend or holiday, which are not leave days. */
export function entriesOnDay(entries: readonly LeaveCalendarEntry[], day: string, holidays: ReadonlyMap<string, Holiday>): LeaveCalendarEntry[] {
  if (dayKind(day, holidays) !== "work") return [];
  return entries.filter((e) => e.startOn <= day && e.endOn >= day);
}

export function holidayMap(holidays: readonly Holiday[]): Map<string, Holiday> {
  return new Map(holidays.map((h) => [h.day, h]));
}

/** "Nadia Karim" for a redacted entry, "Nadia Karim, Casual" when the type is shown. Adds the half day. */
export function entryLabel(e: LeaveCalendarEntry): string {
  const parts = [e.person.name];
  if (e.type) parts.push(e.type.name);
  const text = parts.join(", ");
  return e.part === "full" || e.startOn !== e.endOn ? text : `${text} (${PART_LABEL[e.part].toLowerCase()})`;
}

// ---------- Request form ----------

export interface LeaveDraft {
  typeId: string;
  start: string;
  end: string;
  part: LeavePart;
  reason: string;
  coverUserId: string;
  /** Record mode only: whose leave it is. */
  personId: string;
}

export type LeaveErrors = Partial<Record<"typeId" | "start" | "end" | "reason" | "personId", string>>;

export const REASON_MIN = 3;
export const REASON_MAX = 500;

export function validateLeave(d: LeaveDraft, mode: "ask" | "record" = "ask"): LeaveErrors {
  const errors: LeaveErrors = {};
  if (mode === "record" && !d.personId) errors.personId = "Choose the person who was away.";
  if (!d.typeId) errors.typeId = "Choose a leave type.";
  if (!d.start) errors.start = "Enter the first day.";
  if (!d.end) errors.end = "Enter the last day.";
  else if (d.start && d.end < d.start) errors.end = "The last day must be on or after the first day.";
  const reason = d.reason.trim();
  if (reason.length < REASON_MIN) errors.reason = "Say why in a few words, at least 3 characters.";
  else if (reason.length > REASON_MAX) errors.reason = `Shorten the reason by ${reason.length - REASON_MAX} characters.`;
  return errors;
}

export const hasLeaveErrors = (e: LeaveErrors): boolean => Object.keys(e).length > 0;

/** The part to send: morning and afternoon only apply to a single day. */
export function partToSend(d: Pick<LeaveDraft, "start" | "end" | "part">): LeavePart {
  return d.start && d.start === d.end ? d.part : "full";
}

// ---------- Days typed by a Superadmin ----------

/** "2", "-1.5", "+0.5" to integer half days, or null when it is not a whole or half day (or is zero). */
export function parseDaysToHalfDays(text: string): number | null {
  const clean = text.trim().replace(/^\+/, "").replace("−", "-");
  if (!/^-?\d+(\.\d+)?$/.test(clean)) return null;
  const half = Number(clean) * 2;
  if (!Number.isInteger(half) || half === 0) return null;
  return half;
}

/** Superadmin adjustment amounts: "+2 days", "-0.5 day". */
export function signedDaysLabel(halfDays: number): string {
  return `${halfDays > 0 ? "+" : "-"}${leaveDaysLabel(Math.abs(halfDays))}`;
}
