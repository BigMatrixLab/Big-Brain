import { DHAKA_TZ, formatTaka } from "@big-brain/shared";
import type { DocumentFieldValue } from "@big-brain/types";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

const dhakaParts = new Intl.DateTimeFormat("en-GB", { timeZone: DHAKA_TZ, day: "numeric", month: "numeric", year: "numeric" });

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The date on documents, as everywhere in the product: "Thu 20 Nov 2026". Takes a calendar day
 * ("2026-11-20") or a UTC timestamp, read in Dhaka time.
 */
export function formatDocDate(input: string | Date): string {
  let y: number;
  let m: number;
  let d: number;
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
    [y, m, d] = input.split("-").map(Number) as [number, number, number];
  } else {
    const date = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(date.getTime())) return String(input);
    const parts: Record<string, string> = {};
    for (const part of dhakaParts.formatToParts(date)) parts[part.type] = part.value;
    [y, m, d] = [Number(parts.year), Number(parts.month), Number(parts.day)];
  }
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS[weekday]} ${d} ${SHORT_MONTHS[m - 1]} ${y}`;
}

/** Kept for callers outside the templates. Same format as `formatDocDate`. */
export const formatLetterDate = formatDocDate;

/** "2026-10" -> "October 2026". */
export function formatMonth(month: string): string {
  const [year, m] = month.split("-");
  const name = MONTHS[Number(m) - 1];
  return name && year ? `${name} ${year}` : month;
}

/** Integer poisha -> "৳75,000.00". */
export function formatMoney(value: DocumentFieldValue | undefined): string {
  return typeof value === "number" && Number.isSafeInteger(value) ? formatTaka(value) : "";
}

/** A text or date field as text; dates as formal dates. Empty string when missing. */
export function text(value: DocumentFieldValue | undefined): string {
  if (value === undefined || value === null) return "";
  return String(value).trim();
}

export function date(value: DocumentFieldValue | undefined): string {
  return typeof value === "string" && value ? formatDocDate(value) : "";
}

/** "Misbah Khan" -> "Misbah"; titles such as "Dr" stay with the surname style ("Dr Uddin"). */
export function firstName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts[0] && /^(dr|prof)\.?$/i.test(parts[0])) return `${parts[0]} ${parts.at(-1) ?? ""}`.trim();
  return parts[0] ?? name;
}
