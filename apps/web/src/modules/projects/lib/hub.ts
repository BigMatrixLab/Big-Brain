import { addDayKeys, dayKeyWeekday, logWeekFor } from "@big-brain/shared";
import type { ProjectLogbookMention, ProjectMemberAvailability } from "@big-brain/types";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** The Sunday to Thursday Log Book week (Dhaka) a moment falls in; Friday and Saturday read as the week just ended. */
export function teamWeek(now: number | Date = Date.now()): { from: string; to: string } {
  const from = logWeekFor(now).id;
  return { from, to: addDayKeys(from, 4) };
}

/** "Tue", "Tue to Thu" or "Mon, Wed to Thu": the days a member is off, as runs of working days. */
export function offDaysLabel(days: readonly string[]): string {
  const sorted = [...days].sort();
  const runs: string[][] = [];
  for (const day of sorted) {
    const run = runs[runs.length - 1];
    if (run && addDayKeys(run[run.length - 1] ?? day, 1) === day) run.push(day);
    else runs.push([day]);
  }
  const name = (day: string) => DAY_NAMES[dayKeyWeekday(day)] ?? day;
  return runs.map((run) => (run.length === 1 ? name(run[0] ?? "") : `${name(run[0] ?? "")} to ${name(run[run.length - 1] ?? "")}`)).join(", ");
}

/** What a member's leave is called: the type for Superadmins and the person, "On leave" when the API left it out. */
export function leaveWord(member: ProjectMemberAvailability): string {
  const block = member.blocks.find((b) => b.status === "approved" && b.type);
  return block?.type ? block.type.name : "On leave";
}

/** Members with approved leave days in the range, in the API's order. */
export function membersOff(members: readonly ProjectMemberAvailability[]): ProjectMemberAvailability[] {
  return members.filter((m) => m.leaveDays.length > 0);
}

export interface MentionWeek {
  weekId: string;
  items: ProjectLogbookMention[];
}

/** Mentions grouped by Log Book week, keeping the API's order (newest week first). */
export function groupMentionsByWeek(items: readonly ProjectLogbookMention[]): MentionWeek[] {
  const weeks: MentionWeek[] = [];
  for (const item of items) {
    const last = weeks[weeks.length - 1];
    if (last && last.weekId === item.weekId) last.items.push(item);
    else weeks.push({ weekId: item.weekId, items: [item] });
  }
  return weeks;
}

export interface LineSegment {
  text: string;
  /** Set when the segment is a card reference such as "SCR-42". */
  ref?: string;
}

/** Splits a Log Book line into plain text and card references, so each reference can link to its card. */
export function splitReferences(line: string, references: readonly string[]): LineSegment[] {
  if (references.length === 0) return [{ text: line }];
  const escaped = references.map((r) => r.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const pattern = new RegExp(`(?<![A-Za-z0-9])(?:${escaped})(?![A-Za-z0-9])`, "gi");
  const out: LineSegment[] = [];
  let at = 0;
  for (const match of line.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > at) out.push({ text: line.slice(at, start) });
    out.push({ text: match[0], ref: match[0].toUpperCase() });
    at = start + match[0].length;
  }
  if (at < line.length) out.push({ text: line.slice(at) });
  return out;
}
