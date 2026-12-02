import { schema, type Db } from "@big-brain/db";
import type { Meeting, MeetingActionItem, MeetingNotes } from "@big-brain/types";
import type { MeetingActionItemInputBody, MeetingActionItemPatchBody } from "@big-brain/validation";
import { and, eq, inArray, notInArray } from "drizzle-orm";
import type { Context } from "hono";
import { conflict, forbidden, invalid, notFound } from "../../common/errors";
import { apiOrigin, loadPersonRefs, refOrPlaceholder } from "../../common/people";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { canManage, isInvited, permissionsFor, toActionItem, toMeeting } from "./model";
import { persistMeeting, runBatch } from "./persist";
import { cardRefsOf, type ProjectCtx } from "./projects";
import { lookupsFor, ProjectResolver, visibleMeeting } from "./service";
import type { ActionRow, MeetingRec } from "./types";

/** Notes, action items and attendance. Each is saved on the occurrence itself, which is stored the first time it is written to. */

async function writer(c: Context<AppEnv>, viewer: Viewer, id: string, nowMs: number, what: string) {
  const resolver = new ProjectResolver(c.var.db, viewer);
  const found = await visibleMeeting(c.var.db, viewer, id, nowMs, resolver);
  const project = found.rec.projectId ? await resolver.get(found.rec.projectId) : null;
  const perms = permissionsFor(found.rec, viewer, project, nowMs);
  if (!perms.canEditNotes) forbidden(`Only the organizer, the project's Leads and Admins can change ${what}.`);
  return { ...found, resolver, project };
}

/** The statements that store a not-yet-stored occurrence (none for a stored one). */
function materialize(db: Db, rec: MeetingRec) {
  return rec.stored ? [] : persistMeeting(db, { ...rec, stored: false }, false, []);
}

export async function saveNotes(c: Context<AppEnv>, viewer: Viewer, id: string, text: string, nowMs: number): Promise<MeetingNotes> {
  const db = c.var.db;
  const { rec } = await writer(c, viewer, id, nowMs, "the notes");
  if (text.length > 20_000) invalid("Keep the notes under 20,000 characters.", { fields: { notes: "Shorten the notes." } });
  if (rec.stored) {
    await db.update(schema.meetings).set({ notes: text, notesUpdatedAt: nowMs, notesUpdatedBy: viewer.id, updatedAt: nowMs }).where(eq(schema.meetings.id, rec.id));
  } else {
    await runBatch(db, persistMeeting(db, { ...rec, notes: text, notesUpdatedAt: nowMs, notesUpdatedBy: viewer.id, updatedAt: nowMs }, false, []));
  }
  const refs = await loadPersonRefs(db, apiOrigin(c), [viewer.id]);
  return { text, updatedAt: new Date(nowMs).toISOString(), updatedBy: refOrPlaceholder(refs, viewer.id) };
}

function findItem(rec: MeetingRec, itemId: string): ActionRow {
  return rec.actionItems.find((a) => a.id === itemId) ?? notFound("That action item");
}

function checkAssignee(rec: MeetingRec, assigneeId: string | null | undefined): void {
  if (assigneeId && !isInvited(rec, assigneeId)) invalid("Assign it to someone invited to the meeting.", { fields: { assigneeId: "Choose an invitee." } });
}

/** The card is shown only to people who can open the meeting's project. */
async function itemResponse(c: Context<AppEnv>, row: ActionRow, project: ProjectCtx | null): Promise<MeetingActionItem> {
  const refs = await loadPersonRefs(c.var.db, apiOrigin(c), [row.createdBy, ...(row.assigneeId ? [row.assigneeId] : [])]);
  const cards = project && row.cardId ? await cardRefsOf(c.var.db, [row.cardId]) : undefined;
  return toActionItem(row, { refs, ...(cards ? { cards } : {}) });
}

export async function addActionItem(c: Context<AppEnv>, viewer: Viewer, id: string, input: MeetingActionItemInputBody, nowMs: number): Promise<MeetingActionItem> {
  const db = c.var.db;
  const { rec, project } = await writer(c, viewer, id, nowMs, "the action items");
  const text = input.text.trim();
  if (!text) invalid("Write what needs doing.", { fields: { text: "Write what needs doing." } });
  if (text.length > 300) invalid("Keep it under 300 characters.", { fields: { text: "Keep it under 300 characters." } });
  checkAssignee(rec, input.assigneeId);
  const row: ActionRow = {
    id: newId("mai", nowMs),
    meetingId: rec.id,
    text,
    assigneeId: input.assigneeId ?? null,
    dueOn: input.dueDate ?? null,
    doneAt: null,
    doneBy: null,
    cardId: null,
    position: String(nowMs).padStart(15, "0"),
    createdBy: viewer.id,
    createdAt: nowMs,
    updatedAt: nowMs,
    deletedAt: null,
    deletedBy: null,
  };
  await runBatch(db, [...materialize(db, rec), db.insert(schema.meetingActionItems).values(row)]);
  return itemResponse(c, row, project);
}

export async function updateActionItem(c: Context<AppEnv>, viewer: Viewer, id: string, itemId: string, patch: MeetingActionItemPatchBody, nowMs: number): Promise<MeetingActionItem> {
  const db = c.var.db;
  const resolver = new ProjectResolver(db, viewer);
  const { rec } = await visibleMeeting(db, viewer, id, nowMs, resolver);
  const row = findItem(rec, itemId);
  if (row.deletedAt !== null) notFound("That action item");
  const project = rec.projectId ? await resolver.get(rec.projectId) : null;
  const editor = permissionsFor(rec, viewer, project, nowMs).canManageActionItems;
  const ownCheck = row.assigneeId === viewer.id && Object.keys(patch).every((key) => key === "done") && rec.cancelledAt === null;
  if (!editor && !ownCheck) forbidden("Only the organizer, the project's Leads and Admins can change this action item. Assignees can check off their own.");

  const next: ActionRow = { ...row, updatedAt: nowMs };
  if (patch.text !== undefined) {
    const text = patch.text.trim();
    if (!text) invalid("Write what needs doing.", { fields: { text: "Write what needs doing." } });
    if (text.length > 300) invalid("Keep it under 300 characters.", { fields: { text: "Keep it under 300 characters." } });
    next.text = text;
  }
  if (patch.assigneeId !== undefined) {
    checkAssignee(rec, patch.assigneeId);
    next.assigneeId = patch.assigneeId;
  }
  if (patch.dueDate !== undefined) next.dueOn = patch.dueDate;
  if (patch.done !== undefined) {
    next.doneAt = patch.done ? nowMs : null;
    next.doneBy = patch.done ? viewer.id : null;
  }
  const { id: _id, meetingId: _meetingId, createdAt: _createdAt, createdBy: _createdBy, ...changes } = next;
  await db.update(schema.meetingActionItems).set(changes).where(eq(schema.meetingActionItems.id, row.id));
  return itemResponse(c, next, project);
}

export async function removeActionItem(c: Context<AppEnv>, viewer: Viewer, id: string, itemId: string, nowMs: number): Promise<void> {
  const { rec } = await writer(c, viewer, id, nowMs, "the action items");
  const row = findItem(rec, itemId);
  await c.var.db.update(schema.meetingActionItems).set({ deletedAt: nowMs, deletedBy: viewer.id, updatedAt: nowMs }).where(eq(schema.meetingActionItems.id, row.id));
}

export async function restoreActionItem(c: Context<AppEnv>, viewer: Viewer, id: string, itemId: string, nowMs: number): Promise<MeetingActionItem> {
  const { rec, project } = await writer(c, viewer, id, nowMs, "the action items");
  const row = findItem(rec, itemId);
  await c.var.db.update(schema.meetingActionItems).set({ deletedAt: null, deletedBy: null, updatedAt: nowMs }).where(eq(schema.meetingActionItems.id, row.id));
  return itemResponse(c, { ...row, deletedAt: null, deletedBy: null, updatedAt: nowMs }, project);
}

/** PUT /meetings/:id/attendance: who came. Invitees not listed are marked absent. */
export async function setAttendance(c: Context<AppEnv>, viewer: Viewer, id: string, attendedIds: string[], nowMs: number): Promise<Meeting> {
  const db = c.var.db;
  const resolver = new ProjectResolver(db, viewer);
  const { rec, series } = await visibleMeeting(db, viewer, id, nowMs, resolver);
  const project = rec.projectId ? await resolver.get(rec.projectId) : null;
  if (!permissionsFor(rec, viewer, project, nowMs).canRecordAttendance) {
    if (!canManage(rec, viewer, project)) forbidden("Only the organizer can record attendance.");
    conflict("Attendance can be recorded once the meeting has started.");
  }
  const came = new Set(attendedIds);
  const applied: MeetingRec = { ...rec, invitees: rec.invitees.map((i) => ({ personId: i.personId, attended: came.has(i.personId) })) };
  const record = { attendanceRecordedBy: viewer.id, attendanceRecordedAt: nowMs };
  if (rec.stored) {
    const m = schema.meetingInvitees;
    const here = [...came].filter((p) => rec.invitees.some((i) => i.personId === p));
    const items = [db.update(m).set({ attended: false, ...record }).where(and(eq(m.meetingId, rec.id), here.length > 0 ? notInArray(m.userId, here) : undefined))];
    if (here.length > 0) items.push(db.update(m).set({ attended: true, ...record }).where(and(eq(m.meetingId, rec.id), inArray(m.userId, here))));
    await runBatch(db, items);
  } else {
    await runBatch(db, persistMeeting(db, applied, false, []));
  }
  const lk = await lookupsFor(db, apiOrigin(c), [applied], series ? new Map([[series.id, series]]) : new Map(), resolver);
  return toMeeting(applied, viewer, lk, nowMs);
}
