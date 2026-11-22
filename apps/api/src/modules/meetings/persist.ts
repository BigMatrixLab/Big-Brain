import { schema, type Db } from "@big-brain/db";
import { formatDateTime } from "@big-brain/shared";
import type { MeetingRecurrence } from "@big-brain/types";
import { and, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { notifyItems } from "../../common/notify";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { sendDirectMessages } from "../chat/service";
import { kindToDb, type MeetingRec, type SeriesRow } from "./types";
import type { CleanInput } from "./validate";

type Item = BatchItem<"sqlite">;

/** db.batch() needs a non-empty tuple type. */
export async function runBatch(db: Db, items: Item[]): Promise<void> {
  const [first, ...rest] = items;
  if (first) await db.batch([first, ...rest]);
}

function rowOf(rec: MeetingRec) {
  return {
    id: rec.id,
    projectId: rec.projectId,
    entityId: rec.entityId,
    seriesId: rec.seriesId,
    occurrenceOn: rec.occurrenceOn,
    title: rec.title,
    agenda: rec.agenda,
    startsAt: rec.start,
    endsAt: rec.end,
    kind: kindToDb(rec.kind),
    place: rec.place,
    link: rec.link,
    audience: "specific" as const,
    organizerId: rec.organizerId,
    postToChannel: rec.postToChannel,
    notes: rec.notes,
    notesUpdatedAt: rec.notesUpdatedAt,
    notesUpdatedBy: rec.notesUpdatedBy,
    cancelledAt: rec.cancelledAt,
    cancelledBy: null as string | null,
    cancelReason: rec.cancelReason,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
  };
}

/**
 * Statements that write a meeting: an insert for a new or not-yet-stored occurrence, an update
 * (with the invitee changes) for a stored one. `previousInviteeIds` is who was invited before.
 */
export function persistMeeting(db: Db, rec: MeetingRec, wasStored: boolean, previousInviteeIds: readonly string[], extra: { cancelledBy?: string } = {}): Item[] {
  const row = { ...rowOf(rec), ...(extra.cancelledBy ? { cancelledBy: extra.cancelledBy } : {}) };
  const items: Item[] = [];
  const now = new Set(rec.invitees.map((i) => i.personId));
  if (!wasStored) {
    items.push(db.insert(schema.meetings).values(row));
    for (const i of rec.invitees) items.push(db.insert(schema.meetingInvitees).values({ meetingId: rec.id, userId: i.personId, attended: i.attended }));
    return items;
  }
  const { id: _id, createdAt: _createdAt, cancelledBy: _cancelledBy, ...changes } = row;
  items.push(db.update(schema.meetings).set(extra.cancelledBy ? { ...changes, cancelledBy: extra.cancelledBy } : changes).where(eq(schema.meetings.id, rec.id)));
  const removed = previousInviteeIds.filter((p) => !now.has(p));
  if (removed.length > 0) items.push(db.delete(schema.meetingInvitees).where(and(eq(schema.meetingInvitees.meetingId, rec.id), inArray(schema.meetingInvitees.userId, removed))));
  const known = new Set(previousInviteeIds);
  for (const i of rec.invitees) {
    if (!known.has(i.personId)) items.push(db.insert(schema.meetingInvitees).values({ meetingId: rec.id, userId: i.personId, attended: i.attended }).onConflictDoNothing());
  }
  return items;
}

export function seriesValues(clean: CleanInput, rule: MeetingRecurrence, organizerId: string, nowMs: number) {
  return {
    projectId: clean.project?.id ?? null,
    entityId: clean.entityId,
    organizerId,
    frequency: rule.frequency,
    interval: rule.interval,
    untilOn: rule.until,
    count: rule.count,
    firstStartsAt: clean.start,
    firstEndsAt: clean.end,
    title: clean.title,
    agenda: clean.agenda,
    kind: kindToDb(clean.kind),
    place: clean.place,
    link: clean.link,
    postToChannel: clean.postToChannel,
    inviteeIds: clean.inviteeIds,
    updatedAt: nowMs,
  };
}

export function seriesRowFor(id: string, clean: CleanInput, rule: MeetingRecurrence, organizerId: string, nowMs: number): SeriesRow {
  return { id, ...seriesValues(clean, rule, organizerId, nowMs), endedAt: null, endedBy: null, createdAt: nowMs };
}

/** Stops a series the day before `date`. Ending before its first day ends it outright. */
export function endSeriesBefore(db: Db, series: SeriesRow, date: string, firstDay: string, previousDay: string, by: string, nowMs: number): Item {
  if (date <= firstDay) return db.update(schema.meetingSeries).set({ endedAt: nowMs, endedBy: by, updatedAt: nowMs }).where(eq(schema.meetingSeries.id, series.id));
  return db.update(schema.meetingSeries).set({ untilOn: previousDay, count: null, updatedAt: nowMs }).where(eq(schema.meetingSeries.id, series.id));
}

// ---------- Notices ----------

export type NoticeKind = "invited" | "changed" | "cancelled";

function noticeText(kind: NoticeKind, actor: string, rec: MeetingRec): { title: string; body: string } {
  const when = formatDateTime(rec.start);
  const where = rec.kind === "online" ? (rec.link ?? "") : (rec.place ?? "");
  const verb = kind === "invited" ? "invited you to" : kind === "changed" ? "changed" : "cancelled";
  return { title: `${actor} ${verb} ${rec.title}`, body: `${when}${where ? `, ${where}` : ""}` };
}

/**
 * Notification, email and push rows for a meeting event, to add to the same batch as the
 * write (feature plan: invitees are told by email and a direct message from the organizer).
 */
export async function noticeItems(c: Context<AppEnv>, viewer: Viewer, kind: NoticeKind, rec: MeetingRec, recipientIds: readonly string[]): Promise<Item[]> {
  const { title, body } = noticeText(kind, viewer.name, rec);
  return notifyItems(c.var.db, c.env, {
    recipientIds,
    kind: kind === "invited" ? "meeting_invite" : "meeting_changed",
    title,
    body,
    link: `/meetings/view/?id=${encodeURIComponent(rec.id)}`,
    actorId: viewer.id,
    email: { subject: title, text: `${title}\n${body}\n\nOpen Big-Matrix Ops to see the details.` },
    push: true,
  });
}

/** The organizer's message to the invitees, sent after the batch. A chat failure never fails the meeting write. */
export async function messageInvitees(c: Context<AppEnv>, fromId: string, toIds: readonly string[], kind: NoticeKind, actorName: string, rec: MeetingRec, reason?: string | null): Promise<void> {
  const ids = [...new Set(toIds)].filter((id) => id !== fromId);
  if (ids.length === 0) return;
  const { title, body } = noticeText(kind, actorName, rec);
  const text = `${title}\n${body}${reason ? `\nReason: ${reason}` : ""}`;
  try {
    await sendDirectMessages(c, { fromId, toIds: ids, text });
  } catch (err) {
    console.error("Meeting message failed", err instanceof Error ? err.message : "unknown");
  }
}
