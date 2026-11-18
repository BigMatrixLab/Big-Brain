import { schema, type Db } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import type { EntityId, MeetingRecurrence } from "@big-brain/types";
import { and, asc, between, eq, gt, inArray, isNotNull, lt, or } from "drizzle-orm";
import { notFound } from "../../common/errors";
import { addDays, EXPAND_MS, expandOccurrences, occurrenceOn, type Occurrence } from "./recurrence";
import { kindFromDb, type ActionRow, type InviteeRow, type MeetingRec, type MeetingRow, type SeriesRow } from "./types";

const OCCURRENCE_ID = /^(.+)__(\d{4}-\d{2}-\d{2})$/;
/** D1 allows 100 bound parameters per query. */
const CHUNK = 80;

export async function chunked<R>(ids: readonly string[], run: (chunk: string[]) => Promise<R[]>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) out.push(...(await run(ids.slice(i, i + CHUNK))));
  return out;
}

export const seriesRule = (s: SeriesRow): MeetingRecurrence => ({ frequency: s.frequency, interval: s.interval, until: s.untilOn, count: s.count });
export const seriesFirst = (s: SeriesRow) => ({ start: s.firstStartsAt, end: s.firstEndsAt });

export function recFromRow(row: MeetingRow, invitees: InviteeRow[], items: ActionRow[]): MeetingRec {
  return {
    id: row.id,
    title: row.title,
    start: row.startsAt,
    end: row.endsAt,
    kind: kindFromDb(row.kind),
    place: row.place,
    link: row.link,
    projectId: row.projectId,
    entityId: row.entityId as EntityId | null,
    organizerId: row.organizerId,
    invitees: invitees.map((i) => ({ personId: i.userId, attended: i.attended })),
    agenda: row.agenda,
    notes: row.notes,
    notesUpdatedAt: row.notesUpdatedAt,
    notesUpdatedBy: row.notesUpdatedBy,
    actionItems: items,
    cancelledAt: row.cancelledAt,
    cancelReason: row.cancelReason,
    postToChannel: row.postToChannel,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    seriesId: row.seriesId,
    occurrenceOn: row.occurrenceOn,
    stored: true,
  };
}

/** One occurrence of a series that has no stored row yet. */
export function virtualFromSeries(series: SeriesRow, occurrence: Pick<Occurrence, "date" | "start" | "end">): MeetingRec {
  return {
    id: `${series.id}__${occurrence.date}`,
    title: series.title,
    start: occurrence.start,
    end: occurrence.end,
    kind: kindFromDb(series.kind),
    place: series.place,
    link: series.link,
    projectId: series.projectId,
    entityId: series.entityId as EntityId | null,
    organizerId: series.organizerId,
    invitees: series.inviteeIds.map((personId) => ({ personId, attended: null })),
    agenda: series.agenda,
    notes: "",
    notesUpdatedAt: null,
    notesUpdatedBy: null,
    actionItems: [],
    cancelledAt: null,
    cancelReason: null,
    postToChannel: series.postToChannel,
    createdAt: series.createdAt,
    updatedAt: series.updatedAt,
    seriesId: series.id,
    occurrenceOn: occurrence.date,
    stored: false,
  };
}

/** Invitees and action items for stored meetings (2 queries per 80 meetings). */
export async function hydrate(db: Db, rows: MeetingRow[]): Promise<MeetingRec[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const invitees = await chunked(ids, (chunk) => db.select().from(schema.meetingInvitees).where(inArray(schema.meetingInvitees.meetingId, chunk)).all());
  const items = await chunked(ids, (chunk) =>
    db.select().from(schema.meetingActionItems).where(inArray(schema.meetingActionItems.meetingId, chunk)).orderBy(asc(schema.meetingActionItems.position), asc(schema.meetingActionItems.createdAt)).all(),
  );
  return rows.map((row) =>
    recFromRow(
      row,
      invitees.filter((i) => i.meetingId === row.id),
      items.filter((i) => i.meetingId === row.id),
    ),
  );
}

export async function allSeries(db: Db): Promise<Map<string, SeriesRow>> {
  return new Map((await db.select().from(schema.meetingSeries).all()).map((s) => [s.id, s]));
}

export interface WindowScope {
  /** A project's meetings, whoever is invited. */
  projectId?: string;
  /** Meetings this person organizes or is invited to. */
  personId?: string;
}

/**
 * Every meeting overlapping [from, to): stored ones and occurrences expanded from series
 * (a stored occurrence replaces its original day). 4 queries plus 2 per 80 meetings.
 */
export async function loadWindow(db: Db, from: number, to: number, scope: WindowScope = {}): Promise<{ recs: MeetingRec[]; series: Map<string, SeriesRow> }> {
  const m = schema.meetings;
  const filters = [gt(m.endsAt, from), lt(m.startsAt, to)];
  if (scope.projectId) filters.push(eq(m.projectId, scope.projectId));
  if (scope.personId) {
    const invited = db.select({ id: schema.meetingInvitees.meetingId }).from(schema.meetingInvitees).where(eq(schema.meetingInvitees.userId, scope.personId));
    filters.push(or(eq(m.organizerId, scope.personId), inArray(m.id, invited)) as (typeof filters)[number]);
  }
  const rows = await db.select().from(m).where(and(...filters)).all();
  const exceptionKeys = await db
    .select({ seriesId: m.seriesId, on: m.occurrenceOn })
    .from(m)
    .where(and(isNotNull(m.seriesId), between(m.occurrenceOn, addDays(dhakaDayKey(from), -1), addDays(dhakaDayKey(to), 1))))
    .all();
  const replaced = new Set(exceptionKeys.map((k) => `${k.seriesId}:${k.on}`));
  const series = await allSeries(db);

  const recs = await hydrate(db, rows);
  for (const s of series.values()) {
    if (s.endedAt !== null) continue;
    if (scope.projectId && s.projectId !== scope.projectId) continue;
    if (scope.personId && s.organizerId !== scope.personId && !s.inviteeIds.includes(scope.personId)) continue;
    for (const o of expandOccurrences(seriesRule(s), seriesFirst(s), { from, to })) {
      if (!replaced.has(`${s.id}:${o.date}`)) recs.push(virtualFromSeries(s, o));
    }
  }
  return { recs, series };
}

/**
 * A meeting, an occurrence, or (for a series id) its next occurrence. 2 to 5 queries.
 * Throws not_found for anything else.
 */
export async function findMeeting(db: Db, id: string, nowMs: number): Promise<{ rec: MeetingRec; series: SeriesRow | null }> {
  const row = await db.select().from(schema.meetings).where(eq(schema.meetings.id, id)).get();
  if (row) {
    const [rec] = await hydrate(db, [row]);
    const series = row.seriesId ? ((await db.select().from(schema.meetingSeries).where(eq(schema.meetingSeries.id, row.seriesId)).get()) ?? null) : null;
    return { rec: rec as MeetingRec, series };
  }

  const bySeriesId = await db.select().from(schema.meetingSeries).where(eq(schema.meetingSeries.id, id)).get();
  if (bySeriesId) return { rec: await nextOccurrence(db, bySeriesId, nowMs), series: bySeriesId };

  const match = OCCURRENCE_ID.exec(id);
  if (!match) notFound("That meeting");
  const [, seriesId, date] = match as unknown as [string, string, string];
  const series = await db.select().from(schema.meetingSeries).where(eq(schema.meetingSeries.id, seriesId)).get();
  if (!series || series.endedAt !== null) notFound("That meeting");
  const replaced = await db.select().from(schema.meetings).where(and(eq(schema.meetings.seriesId, seriesId), eq(schema.meetings.occurrenceOn, date))).get();
  if (replaced) {
    const [rec] = await hydrate(db, [replaced]);
    return { rec: rec as MeetingRec, series };
  }
  const occurrence = occurrenceOn(seriesRule(series), seriesFirst(series), date);
  if (!occurrence) notFound("That meeting");
  return { rec: virtualFromSeries(series, occurrence), series };
}

async function nextOccurrence(db: Db, series: SeriesRow, nowMs: number): Promise<MeetingRec> {
  if (series.endedAt !== null) notFound("That meeting");
  const storedRows = await db.select().from(schema.meetings).where(eq(schema.meetings.seriesId, series.id)).all();
  const taken = new Set(storedRows.map((r) => r.occurrenceOn));
  const list: MeetingRec[] = await hydrate(db, storedRows);
  for (const o of expandOccurrences(seriesRule(series), seriesFirst(series), { from: series.firstStartsAt, to: nowMs + EXPAND_MS })) {
    if (!taken.has(o.date)) list.push(virtualFromSeries(series, o));
  }
  list.sort((a, b) => a.start - b.start);
  return list.find((r) => r.end > nowMs) ?? list.at(-1) ?? notFound("That meeting");
}
