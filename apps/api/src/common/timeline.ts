import type { AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import type { Db } from "@big-brain/db";
import type { PersonRef, TimelineEvent, TimelineKind, TimelinePage } from "@big-brain/types";
import { and, eq, lt, or, sql, type SQL } from "drizzle-orm";
import { invalid } from "./errors";
import { loadPersonRefs, refOrPlaceholder } from "./people";

/*
 * Shared plumbing for the activity timelines (docs/01-product/connected-plan.md, Phase 4). Each module returns
 * TimelineRow[] from its own history tables; the person and project timelines merge them, newest first.
 * The cursor is the (time, id) of the last event of the previous page, so paging neither repeats nor skips.
 */

export interface TimelineRow {
  /** "<source>:<row id>", unique across sources. */
  id: string;
  /** Unix ms. */
  at: number;
  kind: TimelineKind;
  summary: string;
  actorId: string | null;
  href?: string;
}

export interface TimelineCursor {
  at: number;
  id: string;
}

export interface TimelineOptions {
  before: TimelineCursor | null;
  /** The page size. Each source fetches `limit + 1` rows. */
  limit: number;
}

export function eventId(source: string, rowId: string): string {
  return `${source}:${rowId}`;
}

export function encodeCursor(row: Pick<TimelineRow, "at" | "id">): string {
  return btoa(`${new Date(row.at).toISOString()}|${row.id}`);
}

/** Null when there is no cursor; invalid_input when it is not one this API made. */
export function decodeCursor(raw: string | undefined): TimelineCursor | null {
  if (!raw) return null;
  let text = "";
  try {
    text = atob(raw);
  } catch {
    invalid("That cursor is not valid. Reload the list.", { before: "cursor" });
  }
  const bar = text.indexOf("|");
  const at = bar > 0 ? Date.parse(text.slice(0, bar)) : Number.NaN;
  const id = bar > 0 ? text.slice(bar + 1) : "";
  if (Number.isNaN(at) || !id) invalid("That cursor is not valid. Reload the list.", { before: "cursor" });
  return { at, id };
}

/**
 * SQL for "older than the cursor" on one source: an earlier time, or the same time with a smaller event id.
 * `source` is the prefix of this source's event ids, so ids compare the way the merge sorts them.
 */
export function olderThan(before: TimelineCursor | null, source: string, atCol: AnySQLiteColumn, idCol: AnySQLiteColumn): SQL | undefined {
  if (!before) return undefined;
  const prefix = `${source}:`;
  const tie: SQL = before.id.startsWith(prefix) ? lt(idCol, before.id.slice(prefix.length)) : prefix < before.id ? sql`1` : sql`0`;
  return or(lt(atCol, before.at), and(eq(atCol, before.at), tie));
}

export function sortNewestFirst(rows: TimelineRow[]): TimelineRow[] {
  return rows.sort((a, b) => b.at - a.at || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}

/** Merges the sources' rows, keeps one page and resolves the actors (1 query). */
export async function mergeTimeline(db: Db, origin: string, sources: TimelineRow[][], limit: number): Promise<TimelinePage> {
  const all = sortNewestFirst(sources.flat());
  const page = all.slice(0, limit);
  const refs = await loadPersonRefs(db, origin, page.map((r) => r.actorId ?? ""));
  const events = page.map((r): TimelineEvent => {
    const actor: PersonRef | null = r.actorId ? refOrPlaceholder(refs, r.actorId) : null;
    const event: TimelineEvent = { id: r.id, at: new Date(r.at).toISOString(), kind: r.kind, summary: r.summary, actor };
    if (r.href) event.href = r.href;
    return event;
  });
  const last = page[page.length - 1];
  return { events, nextCursor: all.length > limit && last ? encodeCursor(last) : null };
}
