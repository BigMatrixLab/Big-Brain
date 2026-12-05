import { schema } from "@big-brain/db";
import { dhakaDayKey, formatDateTime } from "@big-brain/shared";
import type { Meeting, MeetingInput, MeetingRecurrence, MeetingScope } from "@big-brain/types";
import type { MeetingInputBody, MeetingPatchBody } from "@big-brain/validation";
import { and, eq, gt, gte, isNull } from "drizzle-orm";
import type { Context } from "hono";
import { conflict, forbidden, invalid } from "../../common/errors";
import { activityItems } from "../../common/activity";
import { kickDispatcher } from "../../common/notify";
import { apiOrigin } from "../../common/people";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { seriesFirst, seriesRule, virtualFromSeries } from "./load";
import { canManage, toMeeting } from "./model";
import { endSeriesBefore, messageInvitees, noticeItems, persistMeeting, runBatch, seriesRowFor, seriesValues, type NoticeKind } from "./persist";
import { expandOccurrences, addDays } from "./recurrence";
import { lookupsFor, ProjectResolver, visibleMeeting } from "./service";
import type { MeetingRec, SeriesRow } from "./types";
import { mergeInput, validateInput, type CleanInput } from "./validate";

/** The Meeting response for a record just written. */
async function respond(c: Context<AppEnv>, viewer: Viewer, rec: MeetingRec, series: SeriesRow | null, resolver: ProjectResolver, nowMs: number): Promise<Meeting> {
  const lk = await lookupsFor(c.var.db, apiOrigin(c), [rec], series ? new Map([[series.id, series]]) : new Map(), resolver);
  return toMeeting(rec, viewer, lk, nowMs);
}

/** Meeting fields from a validated input, keeping attendance for people still invited. */
function applyClean(rec: MeetingRec, clean: CleanInput, nowMs: number): MeetingRec {
  const kept = new Map(rec.invitees.map((i) => [i.personId, i]));
  return {
    ...rec,
    title: clean.title,
    start: clean.start,
    end: clean.end,
    kind: clean.kind,
    place: clean.place,
    link: clean.link,
    projectId: clean.project?.id ?? null,
    entityId: clean.entityId,
    agenda: clean.agenda,
    postToChannel: clean.postToChannel,
    invitees: clean.inviteeIds.map((personId) => kept.get(personId) ?? { personId, attended: null }),
    updatedAt: nowMs,
  };
}

const toInput = (body: MeetingInputBody | MeetingPatchBody): Partial<MeetingInput> => body as Partial<MeetingInput>;

async function afterWrite(c: Context<AppEnv>, viewer: Viewer, kind: NoticeKind, rec: MeetingRec, recipients: readonly string[], reason?: string | null): Promise<void> {
  kickDispatcher(c.env, c.executionCtx);
  await messageInvitees(c, rec.organizerId, recipients, kind, viewer.name, rec, reason);
}

/** The Superadmin activity row for a meeting event, for the same batch as the write. */
function meetingActivity(c: Context<AppEnv>, viewer: Viewer, event: "meetings.scheduled" | "meetings.changed" | "meetings.cancelled", rec: MeetingRec, text: string, nowMs: number) {
  return activityItems(c.var.db, c.env, { event, actorId: viewer.id, text, place: rec.title, link: `/meetings/view/?id=${encodeURIComponent(rec.id)}`, at: nowMs });
}

/** POST /projects/:id/meetings and POST /meetings. */
export async function createMeeting(c: Context<AppEnv>, viewer: Viewer, pathProjectId: string | undefined, body: MeetingInputBody, nowMs: number): Promise<Meeting> {
  const db = c.var.db;
  const resolver = new ProjectResolver(db, viewer);
  const input = { ...toInput(body), projectId: pathProjectId } as MeetingInput;
  const clean = await validateInput(db, viewer, resolver, input, nowMs);

  let rec: MeetingRec;
  let series: SeriesRow | null = null;
  let items;
  if (clean.recurrence) {
    series = seriesRowFor(newId("mts", nowMs), clean, clean.recurrence, viewer.id, nowMs);
    rec = virtualFromSeries(series, { date: dhakaDayKey(clean.start), start: clean.start, end: clean.end });
    items = [db.insert(schema.meetingSeries).values(series)];
  } else {
    const empty: MeetingRec = {
      id: newId("mtg", nowMs), title: "", start: clean.start, end: clean.end, kind: clean.kind, place: null, link: null, projectId: null, entityId: null,
      organizerId: viewer.id, invitees: [], agenda: "", notes: "", notesUpdatedAt: null, notesUpdatedBy: null, actionItems: [], cancelledAt: null, cancelReason: null,
      postToChannel: false, createdAt: nowMs, updatedAt: nowMs, seriesId: null, occurrenceOn: null, stored: false,
    };
    rec = applyClean(empty, clean, nowMs);
    items = persistMeeting(db, rec, false, []);
  }
  items.push(...(await noticeItems(c, viewer, "invited", rec, clean.inviteeIds)));
  items.push(...(await meetingActivity(c, viewer, "meetings.scheduled", rec, `scheduled ${rec.title} for ${formatDateTime(rec.start)}`, nowMs)));
  await runBatch(db, items);
  await afterWrite(c, viewer, "invited", rec, clean.inviteeIds);
  return respond(c, viewer, rec, series, resolver, nowMs);
}

/** A meeting the viewer may change: not cancelled, not ended. */
async function editable(c: Context<AppEnv>, viewer: Viewer, id: string, nowMs: number, resolver: ProjectResolver) {
  const found = await visibleMeeting(c.var.db, viewer, id, nowMs, resolver);
  const project = found.rec.projectId ? await resolver.get(found.rec.projectId) : null;
  if (!canManage(found.rec, viewer, project)) forbidden("Only the organizer, the project's Leads and Admins can change this meeting.");
  if (found.rec.cancelledAt !== null) conflict("This meeting was cancelled. Create a new one instead.");
  if (found.rec.end <= nowMs) conflict("This meeting has ended and can no longer be changed.");
  return found;
}

const union = (...lists: (readonly string[])[]): string[] => [...new Set(lists.flat())];

/** PATCH /meetings/:id?scope=. */
export async function updateMeeting(c: Context<AppEnv>, viewer: Viewer, id: string, patch: MeetingPatchBody, scope: MeetingScope, nowMs: number): Promise<Meeting> {
  const db = c.var.db;
  const resolver = new ProjectResolver(db, viewer);
  const { rec: target, series } = await editable(c, viewer, id, nowMs, resolver);
  const clean = await validateInput(db, viewer, resolver, mergeInput(toInput(patch), target), nowMs, target);
  const previous = target.invitees.map((i) => i.personId);
  const applied = applyClean(target, clean, nowMs);
  const recipients = union(previous, clean.inviteeIds, [target.organizerId]);
  let items;
  let seriesOut: SeriesRow | null = series;

  if (!series) {
    // A single meeting: edit it, and start a series from it when a rule is given.
    items = [];
    if (clean.recurrence) {
      const created = seriesRowFor(newId("mts", nowMs), clean, clean.recurrence, target.organizerId, nowMs);
      items.push(db.insert(schema.meetingSeries).values(created));
      applied.seriesId = created.id;
      applied.occurrenceOn = dhakaDayKey(clean.start);
      seriesOut = created;
    }
    items.push(...persistMeeting(db, applied, true, previous));
  } else if (scope === "this") {
    items = persistMeeting(db, applied, target.stored, previous);
  } else {
    ({ items, seriesOut } = await followingChange(c, viewer, series, target, applied, clean, previous, nowMs));
  }
  items.push(...(await noticeItems(c, viewer, "changed", applied, recipients)));
  items.push(...(await meetingActivity(c, viewer, "meetings.changed", applied, `changed the meeting ${applied.title} on ${formatDateTime(applied.start)}`, nowMs)));
  await runBatch(db, items);
  await afterWrite(c, viewer, "changed", applied, recipients);
  return respond(c, viewer, applied, applied.seriesId ? seriesOut : null, resolver, nowMs);
}

/** This and following occurrences: change the rule or the series, or split off a new series from this day. */
async function followingChange(c: Context<AppEnv>, viewer: Viewer, series: SeriesRow, target: MeetingRec, applied: MeetingRec, clean: CleanInput, previous: string[], nowMs: number) {
  const db = c.var.db;
  const date = target.occurrenceOn as string;
  const firstDay = dhakaDayKey(series.firstStartsAt);
  const rule: MeetingRecurrence | null = clean.recurrence === undefined ? seriesRule(series) : clean.recurrence;
  const stop = endSeriesBefore(db, series, date, firstDay, addDays(date, -1), viewer.id, nowMs);

  if (rule === null) {
    applied.seriesId = null;
    applied.occurrenceOn = null;
    return { items: [stop, ...persistMeeting(db, applied, target.stored, previous)], seriesOut: null as SeriesRow | null };
  }
  if (date === firstDay) {
    const values = seriesValues(clean, rule, series.organizerId, nowMs);
    return {
      items: [db.update(schema.meetingSeries).set(values).where(eq(schema.meetingSeries.id, series.id)), ...persistMeeting(db, applied, target.stored, previous)],
      seriesOut: { ...series, ...values } as SeriesRow | null,
    };
  }
  const before = expandOccurrences(seriesRule(series), seriesFirst(series), { from: series.firstStartsAt, to: target.start }).filter((o) => o.date < date).length;
  const remaining: MeetingRecurrence = clean.recurrence === undefined && rule.count !== null ? { ...rule, count: Math.max(rule.count - before, 1) } : { ...rule };
  const next = seriesRowFor(newId("mts", nowMs), clean, remaining, series.organizerId, nowMs);
  applied.seriesId = next.id;
  return {
    items: [
      stop,
      db.insert(schema.meetingSeries).values(next),
      db.update(schema.meetings).set({ seriesId: next.id }).where(and(eq(schema.meetings.seriesId, series.id), gte(schema.meetings.occurrenceOn, date))),
      ...persistMeeting(db, applied, target.stored, previous),
    ],
    seriesOut: next as SeriesRow | null,
  };
}

/** POST /meetings/:id/cancel. The meeting stays on record. */
export async function cancelMeeting(c: Context<AppEnv>, viewer: Viewer, id: string, reason: string | null | undefined, scope: MeetingScope, nowMs: number): Promise<Meeting> {
  const db = c.var.db;
  const resolver = new ProjectResolver(db, viewer);
  const { rec, series } = await visibleMeeting(db, viewer, id, nowMs, resolver);
  const project = rec.projectId ? await resolver.get(rec.projectId) : null;
  if (!canManage(rec, viewer, project)) forbidden("Only the organizer, the project's Leads and Admins can cancel this meeting.");
  if (rec.cancelledAt !== null) conflict("This meeting is already cancelled.");
  if (rec.end <= nowMs) conflict("This meeting has ended and can no longer be cancelled.");
  const text = (reason ?? "").trim();
  if (text.length > 500) invalid("Keep the reason under 500 characters.", { fields: { reason: "Keep it under 500 characters." } });

  const previous = rec.invitees.map((i) => i.personId);
  const applied: MeetingRec = { ...rec, cancelledAt: nowMs, cancelReason: text || null, updatedAt: nowMs };
  const items = persistMeeting(db, applied, rec.stored, previous, { cancelledBy: viewer.id });
  if (scope === "following" && series && rec.occurrenceOn) {
    const date = rec.occurrenceOn;
    items.push(endSeriesBefore(db, series, date, dhakaDayKey(series.firstStartsAt), addDays(date, -1), viewer.id, nowMs));
    items.push(
      db
        .update(schema.meetings)
        .set({ cancelledAt: nowMs, cancelledBy: viewer.id, cancelReason: text || null, updatedAt: nowMs })
        .where(and(eq(schema.meetings.seriesId, series.id), gt(schema.meetings.occurrenceOn, date), isNull(schema.meetings.cancelledAt), gt(schema.meetings.endsAt, nowMs))),
    );
  }
  const recipients = union(previous, [rec.organizerId]);
  items.push(...(await noticeItems(c, viewer, "cancelled", applied, recipients)));
  items.push(...(await meetingActivity(c, viewer, "meetings.cancelled", applied, `cancelled ${applied.title} on ${formatDateTime(applied.start)}`, nowMs)));
  await runBatch(db, items);
  await afterWrite(c, viewer, "cancelled", applied, recipients, text || null);
  return respond(c, viewer, applied, series, resolver, nowMs);
}
