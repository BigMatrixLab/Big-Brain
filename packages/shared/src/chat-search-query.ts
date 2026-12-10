import { dhakaToUtc } from "./time";

/*
 * Chat search filters. People type them inside the search box:
 *   from:rafi   in:scriptor   has:file|image|link|poll|gif|clip|pinned   is:urgent   before:2026-11-20   after:2026-11-01
 * Everything else is the text to find. A filter we do not understand stays in the text, so a typo still searches.
 * Dates are Dhaka days: before:D means earlier than D, after:D means later than D (D itself is left out).
 */

export const CHAT_SEARCH_HAS = ["file", "image", "link", "poll", "gif", "clip", "pinned"] as const;
export type ChatSearchHas = (typeof CHAT_SEARCH_HAS)[number];

export interface ChatSearchFilters {
  /** What to find in the message text. Empty when only filters were typed. */
  text: string;
  /** Names or handles after `from:`, lowercase, any of them. */
  from: string[];
  /** Channel names after `in:`, lowercase, any of them. */
  channels: string[];
  has: ChatSearchHas[];
  urgent: boolean;
  /** Messages created at or after this instant (UTC ms). */
  afterMs: number | null;
  /** Messages created before this instant (UTC ms). */
  beforeMs: number | null;
  /** Whether any filter was understood. */
  filtered: boolean;
}

const FILTER = /^(from|in|has|is|before|after):(.+)$/i;

function dayStart(value: string, plusDays: number): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return dhakaToUtc(Number(m[1]), month, day + plusDays).getTime();
}

export function parseChatSearch(raw: string): ChatSearchFilters {
  const out: ChatSearchFilters = { text: "", from: [], channels: [], has: [], urgent: false, afterMs: null, beforeMs: null, filtered: false };
  const words: string[] = [];
  for (const token of raw.trim().split(/\s+/).filter(Boolean)) {
    const m = FILTER.exec(token);
    const kind = m?.[1]?.toLowerCase();
    const value = (m?.[2] ?? "").toLowerCase();
    if (kind === "from" && value.replace(/^@/, "")) out.from.push(value.replace(/^@/, ""));
    else if (kind === "in" && value.replace(/^#/, "")) out.channels.push(value.replace(/^#/, ""));
    else if (kind === "has" && (CHAT_SEARCH_HAS as readonly string[]).includes(value)) out.has.push(value as ChatSearchHas);
    else if (kind === "is" && value === "urgent") out.urgent = true;
    else if (kind === "before" && dayStart(value, 0) !== null) out.beforeMs = dayStart(value, 0);
    else if (kind === "after" && dayStart(value, 1) !== null) out.afterMs = dayStart(value, 1);
    else {
      words.push(token);
      continue;
    }
    out.filtered = true;
  }
  out.text = words.join(" ");
  return out;
}
