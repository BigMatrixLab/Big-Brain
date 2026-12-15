import { schema, type Db } from "@big-brain/db";
import { dhakaDayKey, logWeekFor, suggestionText } from "@big-brain/shared";
import { eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { loadPeople } from "../../common/people";
import { newId } from "../../lib/ids";
import { cardsForLogBookMany } from "../projects/service";
import { excusedWeeks, isBeforeStart, writesLogBook, type EntryRow } from "./service";

const WEEK_MS = 7 * 86_400_000;
/** People per batch: two statements each, kept well under D1's limit. */
const CHUNK = 20;

/**
 * Thursday evening (Dhaka): fills this week's Log Book from each person's cards, so nobody has to write it
 * (feature plan, Log Book). Cards assigned to them in To do, In progress, In review, and Done this week become
 * lines, and the entry counts as submitted on time. Left alone: the CEO, people on leave all week, and anyone
 * who already has a submitted entry or lines of their own. People with no cards get nothing. Safe to run twice.
 */
export async function autoFillLogBook(db: Db, nowMs: number): Promise<{ filled: number; skipped: number }> {
  const week = logWeekFor(nowMs);
  const people = [...(await loadPeople(db, "")).values()].filter((p) => writesLogBook(p) && !isBeforeStart(p, week, nowMs));
  if (people.length === 0) return { filled: 0, skipped: 0 };
  const excused = await excusedWeeks(db, people, nowMs);
  const entries = await db.select().from(schema.logbookEntries).where(eq(schema.logbookEntries.weekStartOn, week.id)).all();
  const byUser = new Map<string, EntryRow>(entries.map((e) => [e.userId, e]));

  const candidates = people.filter((p) => {
    if (excused.has(`${p.id}:${week.id}`)) return false;
    const own = byUser.get(p.id);
    return !own || (!own.submittedAt && own.bullets.length === 0);
  });
  const cards = await cardsForLogBookMany(db, candidates.map((p) => p.id), week.start.getTime(), week.start.getTime() + WEEK_MS - 1, true);
  const order = { done: 0, review: 1, progress: 2, todo: 3 } as const;

  const statements: BatchItem<"sqlite">[][] = [];
  let filled = 0;
  for (let i = 0; i < candidates.length; i += CHUNK) {
    const chunk: BatchItem<"sqlite">[] = [];
    for (const person of candidates.slice(i, i + CHUNK)) {
      const mine = [...(cards.get(person.id) ?? [])].sort((a, b) => order[a.stage] - order[b.stage]);
      if (mine.length === 0) continue;
      const day = dhakaDayKey(nowMs);
      const lines = mine.map((card) => ({ id: newId("ln"), text: suggestionText(card), day }));
      const own = byUser.get(person.id);
      const id = own?.id ?? newId("lbe", nowMs);
      const set = { bullets: lines, status: "submitted" as const, submittedAt: nowMs, isLate: false, autoFilled: true, editCount: 0, savedAt: nowMs, updatedAt: nowMs };
      chunk.push(
        own
          ? db.update(schema.logbookEntries).set(set).where(eq(schema.logbookEntries.id, id))
          : db.insert(schema.logbookEntries).values({ id, userId: person.id, weekStartOn: week.id, createdAt: nowMs, ...set }),
        db.insert(schema.logbookEntryHistory).values({ id: newId("lbv", nowMs), entryId: id, kind: "submitted", bullets: lines.map((l) => l.text), editedBy: person.id, editedAt: nowMs }),
      );
      filled += 1;
    }
    if (chunk.length > 0) statements.push(chunk);
  }
  for (const chunk of statements) await db.batch(chunk as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  return { filled, skipped: candidates.length - filled };
}
