import { schema, type Db } from "@big-brain/db";
import {
  cardReferencesIn,
  dhakaDayKey,
  isFutureLogWeek,
  isLate,
  isLogWeekOver,
  logWeekFor,
  parseLogWeekId,
  recentLogWeeks,
  shiftLogWeek,
  type LogWeek,
} from "@big-brain/shared";
import type {
  EntityId,
  LogBookEntry,
  LogBookGridRow,
  LogBookGridState,
  LogBookStatus,
  LogBookTeam,
  LogBookVersion,
  LogBookWeek,
  LogBookWeekSummary,
  Person,
} from "@big-brain/types";
import { and, asc, eq, gte, isNotNull } from "drizzle-orm";
import type { Context } from "hono";
import { invalid, notFound } from "../../common/errors";
import { apiOrigin, loadPeople, loadPersonRefs, refOrPlaceholder } from "../../common/people";
import type { AppEnv } from "../../env";
import { fullyOnLeaveWeeks } from "../leave/service";

/*
 * Log Book rules (feature plan, Log Book): weeks run Sunday to Thursday in Dhaka, an entry is
 * Late when submitted after Thursday 23:59:59 Dhaka, the CEO (roles.logbook_exempt) is exempt.
 * Everything takes `nowMs` so rules can be tested at any moment.
 */

/** The Log Book started on this Sunday (Dhaka): ten weeks before the demo data's current week. */
export const LOG_BOOK_START = "2026-09-13";

export type EntryRow = typeof schema.logbookEntries.$inferSelect;

export const writesLogBook = (person: Pick<Person, "status" | "logBookExempt">): boolean => person.status === "active" && !person.logBookExempt;

/** The earliest week a person must log: the Log Book start, or their first full week. */
export function firstWeekFor(person: Pick<Person, "joinedAt">): LogWeek {
  const start = parseLogWeekId(LOG_BOOK_START) as LogWeek;
  const joined = logWeekFor(person.joinedAt);
  const firstFull = dhakaDayKey(person.joinedAt) === joined.id ? joined : shiftLogWeek(joined, 1);
  return firstFull.start.getTime() > start.start.getTime() ? firstFull : start;
}

/** Before the Log Book started for this person. The current week is always open, even in a joining week. */
export function isBeforeStart(person: Pick<Person, "joinedAt">, week: LogWeek, nowMs: number): boolean {
  return week.start.getTime() < firstWeekFor(person).start.getTime() && week.id !== logWeekFor(nowMs).id;
}

export function toApiWeek(week: LogWeek): LogBookWeek {
  return { weekId: week.id, start: week.start.toISOString(), end: week.end.toISOString() };
}

/** The week from an id, checked: a real date, not in the future. "current" or no id means this week. */
export function resolveWeek(weekId: string | undefined, nowMs: number): LogWeek {
  if (weekId === undefined || weekId === "current") return logWeekFor(nowMs);
  const week = parseLogWeekId(weekId);
  if (!week) invalid("That week is not a date. Use the Sunday that starts it, like 2026-11-15.", { weekId });
  if (isFutureLogWeek(week, nowMs)) invalid("Future weeks cannot be logged yet.", { weekId });
  return week;
}

/**
 * `excused`: the person's Sunday to Thursday days that week are all approved leave or holidays
 * (see excusedWeeks). Such a week is never late or missing; with nothing submitted it reads "exempt".
 */
export function statusOf(person: Pick<Person, "logBookExempt">, week: LogWeek, entry: EntryRow | undefined, nowMs: number, excused = false): LogBookStatus {
  if (person.logBookExempt) return "exempt";
  if (entry?.submittedAt) return !excused && isLate(week, entry.submittedAt) ? "late" : "submitted";
  if (!isLogWeekOver(week, nowMs)) return "draft";
  return excused ? "exempt" : "missing";
}

/**
 * "userId:weekId" keys for each person's excused weeks, from their first Log Book week to now.
 * Asks the leave module, the only way Log Book reads leave. (3 queries)
 */
export async function excusedWeeks(db: Db, people: readonly Pick<Person, "id" | "joinedAt">[], nowMs: number): Promise<Set<string>> {
  if (people.length === 0) return new Set();
  const current = logWeekFor(nowMs);
  const earliest = people.map(firstWeekFor).reduce((a, b) => (a.start.getTime() <= b.start.getTime() ? a : b));
  const weekIds: string[] = [];
  for (let w = earliest; w.start.getTime() <= current.start.getTime(); w = shiftLogWeek(w, 1)) weekIds.push(w.id);
  return fullyOnLeaveWeeks(db, people.map((p) => p.id), weekIds);
}

/** Whether one person's week is excused. (3 queries) */
export async function weekExcused(db: Db, userId: string, weekId: string): Promise<boolean> {
  return (await fullyOnLeaveWeeks(db, [userId], [weekId])).has(`${userId}:${weekId}`);
}

export function toEntry(viewerId: string, person: Person, week: LogWeek, entry: EntryRow | undefined, nowMs: number, excused = false): LogBookEntry {
  return {
    ...toApiWeek(week),
    id: entry?.id ?? null,
    person: { id: person.id, name: person.name, role: person.role, ...(person.avatarUrl ? { avatarUrl: person.avatarUrl } : {}) },
    status: statusOf(person, week, entry, nowMs, excused),
    lines: entry?.bullets ?? [],
    submittedAt: entry?.submittedAt ? new Date(entry.submittedAt).toISOString() : null,
    savedAt: entry ? new Date(entry.savedAt).toISOString() : null,
    editCount: entry?.editCount ?? 0,
    autoFilled: entry?.autoFilled ?? false,
    editable: person.id === viewerId && writesLogBook(person),
    firstWeekId: firstWeekFor(person).id,
    now: new Date(nowMs).toISOString(),
  };
}

/** The person whose log is read or written (2 queries). */
export async function loadSubject(c: Context<AppEnv>, db: Db, personId: string): Promise<Person> {
  const person = (await loadPeople(db, apiOrigin(c), [personId])).get(personId);
  if (!person) notFound("That person");
  return person;
}

/** Ended weeks with nothing submitted, oldest first. */
export function missingFrom(person: Person, submittedWeekIds: ReadonlySet<string>, nowMs: number, excused: ReadonlySet<string> = new Set()): LogWeek[] {
  if (!writesLogBook(person)) return [];
  const out: LogWeek[] = [];
  for (let week = firstWeekFor(person); isLogWeekOver(week, nowMs); week = shiftLogWeek(week, 1)) {
    if (!submittedWeekIds.has(week.id) && !excused.has(`${person.id}:${week.id}`)) out.push(week);
  }
  return out;
}

async function submittedWeekIds(db: Db, userId: string): Promise<Set<string>> {
  const rows = await db
    .select({ week: schema.logbookEntries.weekStartOn })
    .from(schema.logbookEntries)
    .where(and(eq(schema.logbookEntries.userId, userId), isNotNull(schema.logbookEntries.submittedAt)))
    .all();
  return new Set(rows.map((r) => r.week));
}

/** Past weeks a person has not logged, oldest first. Empty for the CEO and for people not active. (2 queries) */
export async function missingWeeksFor(db: Db, userId: string, nowMs: number): Promise<LogBookWeek[]> {
  const person = (await loadPeople(db, "", [userId])).get(userId);
  if (!person || !writesLogBook(person)) return [];
  return missingFrom(person, await submittedWeekIds(db, userId), nowMs, await excusedWeeks(db, [person], nowMs)).map(toApiWeek);
}

/** One person's status for one week (for dashboards). `week` is a week id or any Dhaka date in it. (3 queries) */
export async function weekStateFor(db: Db, userId: string, week: string | { weekId: string } | LogWeek, nowMs: number = Date.now()): Promise<LogBookStatus> {
  const id = typeof week === "string" ? week : "weekId" in week ? week.weekId : week.id;
  const resolved = parseLogWeekId(id);
  if (!resolved) invalid("That week is not a date. Use the Sunday that starts it, like 2026-11-15.", { weekId: id });
  const person = (await loadPeople(db, "", [userId])).get(userId);
  if (!person) notFound("That person");
  const entry = await db.select().from(schema.logbookEntries).where(and(eq(schema.logbookEntries.userId, userId), eq(schema.logbookEntries.weekStartOn, resolved.id))).get();
  return statusOf(person, resolved, entry, nowMs, await weekExcused(db, userId, resolved.id));
}

/** Week summaries, newest first, this week included. Only weeks the person must log. (1 query) */
export async function weekSummaries(db: Db, person: Person, count: number, nowMs: number): Promise<LogBookWeekSummary[]> {
  if (!writesLogBook(person)) return [];
  const first = firstWeekFor(person);
  const weeks = recentLogWeeks(nowMs, Math.min(Math.max(1, count), 60)).filter((w) => w.start.getTime() >= first.start.getTime());
  if (weeks.length === 0) return [];
  const rows = await db
    .select()
    .from(schema.logbookEntries)
    .where(and(eq(schema.logbookEntries.userId, person.id), gte(schema.logbookEntries.weekStartOn, (weeks[0] as LogWeek).id)))
    .all();
  const byWeek = new Map(rows.map((r) => [r.weekStartOn, r]));
  const excused = await excusedWeeks(db, [person], nowMs);
  return weeks
    .reverse()
    .map((week) => {
      const entry = byWeek.get(week.id);
      return {
        ...toApiWeek(week),
        status: statusOf(person, week, entry, nowMs, excused.has(`${person.id}:${week.id}`)),
        lineCount: entry?.bullets.length ?? 0,
        submittedAt: entry?.submittedAt ? new Date(entry.submittedAt).toISOString() : null,
        editCount: entry?.editCount ?? 0,
      };
    });
}

/** Every saved version of an entry, oldest first. (2 queries) */
export async function entryVersions(c: Context<AppEnv>, db: Db, entry: EntryRow | undefined, week: LogWeek): Promise<LogBookVersion[]> {
  if (!entry) return [];
  const rows = await db.select().from(schema.logbookEntryHistory).where(eq(schema.logbookEntryHistory.entryId, entry.id)).orderBy(asc(schema.logbookEntryHistory.editedAt), asc(schema.logbookEntryHistory.id)).all();
  const refs = await loadPersonRefs(db, apiOrigin(c), rows.map((r) => r.editedBy));
  return rows.map((r, i) => ({
    id: r.id,
    number: i + 1,
    kind: r.kind,
    at: new Date(r.editedAt).toISOString(),
    by: refOrPlaceholder(refs, r.editedBy),
    afterDeadline: isLate(week, r.editedAt),
    lines: [...r.bullets],
  }));
}

export interface GridOptions {
  /** Origin for avatar URLs (apiOrigin(c)). */
  origin?: string;
  nowMs?: number;
}

function inEntity(person: Person, entity: "all" | EntityId | undefined): boolean {
  return !entity || entity === "all" || person.entityIds.includes(entity);
}

/** People by weeks for the Admin grid (and the dashboards). Two queries plus the people lookups. */
export async function logBookGrid(db: Db, count: 6 | 10, entity?: "all" | EntityId, options: GridOptions = {}): Promise<LogBookTeam> {
  const nowMs = options.nowMs ?? Date.now();
  const weeks = recentLogWeeks(nowMs, count);
  const current = logWeekFor(nowMs);
  const everyone = await loadPeople(db, options.origin ?? "");
  const writers = [...everyone.values()].filter((p) => writesLogBook(p) && inEntity(p, entity)).sort((a, b) => a.name.localeCompare(b.name));
  const ids = new Set(writers.map((p) => p.id));
  const excused = await excusedWeeks(db, writers, nowMs);
  const submitted = (
    await db
      .select({ userId: schema.logbookEntries.userId, week: schema.logbookEntries.weekStartOn, at: schema.logbookEntries.submittedAt })
      .from(schema.logbookEntries)
      .where(isNotNull(schema.logbookEntries.submittedAt))
      .all()
  ).filter((r) => ids.has(r.userId) && r.at !== null);
  const byUser = new Map<string, Map<string, number>>();
  for (const r of submitted) {
    const weeksOfUser = byUser.get(r.userId) ?? new Map<string, number>();
    weeksOfUser.set(r.week, r.at as number);
    byUser.set(r.userId, weeksOfUser);
  }

  const rows: LogBookGridRow[] = writers.map((person) => {
    const mine = byUser.get(person.id) ?? new Map<string, number>();
    const first = firstWeekFor(person);
    const states: Record<string, LogBookGridState> = {};
    for (const week of weeks) {
      const at = mine.get(week.id);
      if (week.start.getTime() < first.start.getTime()) states[week.id] = "exempt";
      else if (at !== undefined) states[week.id] = !excused.has(`${person.id}:${week.id}`) && isLate(week, at) ? "late" : "submitted";
      else if (isFutureLogWeek(week, nowMs)) states[week.id] = "future";
      else if (!isLogWeekOver(week, nowMs)) states[week.id] = "open";
      else states[week.id] = excused.has(`${person.id}:${week.id}`) ? "exempt" : "missing";
    }
    const missing = missingFrom(person, new Set(mine.keys()), nowMs, excused);
    const row: LogBookGridRow = {
      person: { id: person.id, name: person.name, role: person.role, entityIds: person.entityIds },
      states,
      missingCount: missing.length,
      oldestMissingWeekId: missing[0]?.id ?? null,
    };
    if (person.avatarUrl) row.person.avatarUrl = person.avatarUrl;
    if (person.title) row.person.title = person.title;
    return row;
  });

  const lateThisWeek = writers.filter((p) => [...(byUser.get(p.id) ?? new Map<string, number>())].some(([week, at]) => week !== current.id && logWeekFor(at).id === current.id)).length;

  return {
    weeks: weeks.map(toApiWeek),
    currentWeekId: current.id,
    rows,
    summary: {
      people: rows.length,
      submittedThisWeek: rows.filter((r) => r.states[current.id] === "submitted").length,
      lateThisWeek,
      peopleMissing: rows.filter((r) => r.missingCount > 0).length,
      weeksMissing: rows.reduce((sum, r) => sum + r.missingCount, 0),
    },
    now: new Date(nowMs).toISOString(),
  };
}

/** Log Book people (active, not exempt) in an entity, with their missing weeks. For reminders. */
export async function peopleWithMissingWeeks(db: Db, entity: "all" | EntityId | undefined, nowMs: number): Promise<{ person: Person; weeks: LogWeek[] }[]> {
  const everyone = await loadPeople(db, "");
  const writers = [...everyone.values()].filter((p) => writesLogBook(p) && inEntity(p, entity));
  const ids = new Set(writers.map((p) => p.id));
  const excused = await excusedWeeks(db, writers, nowMs);
  const rows = (await db.select({ userId: schema.logbookEntries.userId, week: schema.logbookEntries.weekStartOn }).from(schema.logbookEntries).where(isNotNull(schema.logbookEntries.submittedAt)).all()).filter((r) => ids.has(r.userId));
  const byUser = new Map<string, Set<string>>();
  for (const r of rows) byUser.set(r.userId, (byUser.get(r.userId) ?? new Set<string>()).add(r.week));
  return writers
    .map((person) => ({ person, weeks: missingFrom(person, byUser.get(person.id) ?? new Set<string>(), nowMs, excused) }))
    .filter((r) => r.weeks.length > 0);
}

export interface LogBookLineHit {
  userId: string;
  weekId: string;
  lineId: string;
  text: string;
  /** Card references found in the line, upper case: ["SCR-42"]. */
  references: string[];
  submittedAt: number;
}

/** Most hits `linesWithReferences` returns. */
export const LINE_HIT_LIMIT = 200;

/**
 * Submitted Log Book lines of the last `weeks` weeks (this week included) that name a card of the
 * project with this key, such as "SCR-42" for key "SCR". Drafts stay private to their author and are
 * left out. Newest week first, then earliest submitted. The caller decides who may see them. (1 query)
 */
export async function linesWithReferences(db: Db, projectKey: string, weeks: number, nowMs: number): Promise<{ fromWeekId: string; hits: LogBookLineHit[] }> {
  const window = recentLogWeeks(nowMs, Math.min(Math.max(1, weeks), 60));
  const fromWeekId = (window[0] as LogWeek).id;
  const rows = await db
    .select()
    .from(schema.logbookEntries)
    .where(and(isNotNull(schema.logbookEntries.submittedAt), gte(schema.logbookEntries.weekStartOn, fromWeekId)))
    .all();
  const hits: LogBookLineHit[] = [];
  for (const row of rows) {
    for (const line of row.bullets) {
      const found = cardReferencesIn(line.text, projectKey);
      if (found.length > 0) hits.push({ userId: row.userId, weekId: row.weekStartOn, lineId: line.id, text: line.text, references: found, submittedAt: row.submittedAt as number });
    }
  }
  hits.sort((a, b) => b.weekId.localeCompare(a.weekId) || a.submittedAt - b.submittedAt || a.lineId.localeCompare(b.lineId));
  return { fromWeekId, hits: hits.slice(0, LINE_HIT_LIMIT) };
}
