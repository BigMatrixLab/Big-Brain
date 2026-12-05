import { schema, type Db } from "@big-brain/db";
import { dhakaDayKey, formatDate, isLate, type LogWeek } from "@big-brain/shared";
import type { LogBookEntry, LogBookLine } from "@big-brain/types";
import { and, desc, eq } from "drizzle-orm";
import type { Context } from "hono";
import { activityItems } from "../../common/activity";
import { conflict, forbidden, invalid } from "../../common/errors";
import { kickDispatcher } from "../../common/notify";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { type EntryRow, firstWeekFor, loadSubject, resolveWeek, toEntry, weekExcused, writesLogBook } from "./service";

/** Saves within this time of the last edit by the same person are one version, so typing does not flood the history. */
export const EDIT_MERGE_MS = 15 * 60_000;

/** Checks the signed-in person may write this week; returns them and the week. */
export async function writableWeek(c: Context<AppEnv>, db: Db, viewer: Viewer, weekId: string, nowMs: number) {
  if (viewer.logbookExempt) forbidden("You are exempt from the Log Book, so there is nothing to write.");
  const week = resolveWeek(weekId, nowMs);
  const person = await loadSubject(c, db, viewer.id);
  if (week.start.getTime() < firstWeekFor(person).start.getTime()) invalid("This week is before your Log Book started.", { weekId });
  if (!writesLogBook(person)) forbidden("Your account cannot write a Log Book.");
  return { person, week };
}

export function cleanLines(input: { id?: string; text: string }[], existing: LogBookLine[], today: string): LogBookLine[] {
  if (input.length > 60) invalid("A week can have at most 60 lines. Merge some lines.");
  const known = new Map(existing.map((l) => [l.id, l]));
  return input
    .map((line) => ({ id: line.id || newId("ln"), text: line.text.replace(/\s+/g, " ").trim() }))
    .filter((line) => line.text !== "")
    .map((line) => {
      if (line.text.length > 500) invalid("Keep each line under 500 characters. Split long lines in two.");
      return { ...line, day: known.get(line.id)?.day ?? today };
    });
}

const sameTexts = (a: string[], b: string[]) => a.length === b.length && a.every((text, i) => text === b[i]);

/**
 * Saves a draft, edits a submitted entry, or submits (docs/07-api, Log Book). An edit after
 * submission writes logbook_entry_history in the same batch as the change.
 */
export async function saveWeek(
  c: Context<AppEnv>,
  db: Db,
  viewer: Viewer,
  weekId: string,
  input: { lines: { id?: string; text: string }[]; submit: boolean },
  nowMs: number,
): Promise<LogBookEntry> {
  const { person, week } = await writableWeek(c, db, viewer, weekId, nowMs);
  const existing = await db.select().from(schema.logbookEntries).where(and(eq(schema.logbookEntries.userId, viewer.id), eq(schema.logbookEntries.weekStartOn, week.id))).get();
  const lines = cleanLines(input.lines, existing?.bullets ?? [], dhakaDayKey(nowMs));
  const texts = lines.map((l) => l.text);
  let saved: EntryRow;

  if (input.submit) {
    if (existing?.submittedAt) conflict("This week is already submitted. Changes now save as you type.");
    if (lines.length === 0) invalid("Write at least one line to submit.");
    saved = await submitEntry(c, db, viewer.id, week, existing, lines, nowMs);
  } else if (existing?.submittedAt) {
    if (lines.length === 0) invalid("A submitted log needs at least one line. Add a line, or keep the old ones.");
    saved = await editEntry(c, db, viewer.id, week, existing, lines, texts, nowMs);
  } else {
    saved = await saveDraftEntry(db, viewer.id, week, existing, lines, nowMs);
  }
  return toEntry(viewer.id, person, week, saved, nowMs, await weekExcused(db, person.id, week.id));
}

async function saveDraftEntry(db: Db, userId: string, week: LogWeek, existing: EntryRow | undefined, lines: LogBookLine[], nowMs: number): Promise<EntryRow> {
  if (existing) {
    const next = { ...existing, bullets: lines, savedAt: nowMs, updatedAt: nowMs };
    await db.update(schema.logbookEntries).set({ bullets: lines, savedAt: nowMs, updatedAt: nowMs }).where(eq(schema.logbookEntries.id, existing.id));
    return next;
  }
  const row: EntryRow = { id: newId("lbe", nowMs), userId, weekStartOn: week.id, bullets: lines, status: "draft", submittedAt: null, editCount: 0, isLate: false, savedAt: nowMs, createdAt: nowMs, updatedAt: nowMs };
  await db.insert(schema.logbookEntries).values(row);
  return row;
}

async function submitEntry(c: Context<AppEnv>, db: Db, userId: string, week: LogWeek, existing: EntryRow | undefined, lines: LogBookLine[], nowMs: number): Promise<EntryRow> {
  const late = isLate(week, nowMs);
  const row: EntryRow = {
    id: existing?.id ?? newId("lbe", nowMs),
    userId,
    weekStartOn: week.id,
    bullets: lines,
    status: "submitted",
    submittedAt: nowMs,
    editCount: 0,
    isLate: late,
    savedAt: nowMs,
    createdAt: existing?.createdAt ?? nowMs,
    updatedAt: nowMs,
  };
  const version = db.insert(schema.logbookEntryHistory).values({ id: newId("lbv", nowMs), entryId: row.id, kind: "submitted", bullets: lines.map((l) => l.text), editedBy: userId, editedAt: nowMs });
  const write = existing
    ? db.update(schema.logbookEntries).set({ bullets: lines, status: "submitted", submittedAt: nowMs, isLate: late, editCount: 0, savedAt: nowMs, updatedAt: nowMs }).where(eq(schema.logbookEntries.id, row.id))
    : db.insert(schema.logbookEntries).values(row);
  const place = "Log Book";
  const link = `/logbook/?person=${encodeURIComponent(userId)}&week=${week.id}`;
  const weekWords = `the week of ${formatDate(week.start)}`;
  const submitted = await activityItems(db, c.env, { event: "logbook.entry_submitted", actorId: userId, text: `submitted the Log Book entry for ${weekWords}`, place, link, at: nowMs });
  const lateItems = late ? await activityItems(db, c.env, { event: "logbook.entry_late", actorId: userId, text: `submitted the Log Book entry for ${weekWords} late`, place, link, at: nowMs }) : [];
  await db.batch([write, version, ...submitted, ...lateItems]);
  kickDispatcher(c.env, c.executionCtx);
  return row;
}

async function editEntry(c: Context<AppEnv>, db: Db, userId: string, week: LogWeek, existing: EntryRow, lines: LogBookLine[], texts: string[], nowMs: number): Promise<EntryRow> {
  const last = await db.select().from(schema.logbookEntryHistory).where(eq(schema.logbookEntryHistory.entryId, existing.id)).orderBy(desc(schema.logbookEntryHistory.editedAt), desc(schema.logbookEntryHistory.id)).get();
  let editCount = existing.editCount;
  const statements = [];
  let recorded = false;
  if (!last || !sameTexts(last.bullets, texts)) {
    const merge = last && last.kind === "edited" && last.editedBy === userId && nowMs - last.editedAt < EDIT_MERGE_MS;
    if (merge) {
      statements.push(db.update(schema.logbookEntryHistory).set({ bullets: texts, editedAt: nowMs }).where(eq(schema.logbookEntryHistory.id, last.id)));
    } else {
      statements.push(db.insert(schema.logbookEntryHistory).values({ id: newId("lbv", nowMs), entryId: existing.id, kind: "edited", bullets: texts, editedBy: userId, editedAt: nowMs }));
      editCount += 1;
      recorded = true;
    }
  }
  statements.push(db.update(schema.logbookEntries).set({ bullets: lines, editCount, savedAt: nowMs, updatedAt: nowMs }).where(eq(schema.logbookEntries.id, existing.id)));
  // One activity row per new history version, so typing within the merge window does not flood the email.
  if (recorded) {
    const link = `/logbook/?person=${encodeURIComponent(userId)}&week=${week.id}`;
    statements.push(...(await activityItems(db, c.env, { event: "logbook.entry_edited", actorId: userId, text: `edited the Log Book entry for the week of ${formatDate(week.start)} after submitting`, place: "Log Book", link, at: nowMs })));
  }
  const [first, ...rest] = statements;
  await db.batch([first as (typeof statements)[number], ...rest]);
  if (recorded) kickDispatcher(c.env, c.executionCtx);
  return { ...existing, bullets: lines, editCount, savedAt: nowMs, updatedAt: nowMs };
}
