import type { EntityId, Meeting, MeetingActionItem, MeetingActionItemCard, MeetingPermissions, MeetingSummary, PersonRef } from "@big-brain/types";
import { refOrPlaceholder } from "../../common/people";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import type { ProjectCtx } from "./projects";
import { seriesFirst, seriesRule } from "./load";
import type { ActionRow, MeetingRec, SeriesRow } from "./types";

/** Everything a response needs besides the meeting itself. */
export interface Lookups {
  refs: Map<string, PersonRef>;
  projects: Map<string, ProjectCtx | null>;
  series: Map<string, SeriesRow>;
  /** Cards that action items became, by card id; only for projects the viewer can open. */
  cards?: Map<string, MeetingActionItemCard>;
}

type WhoLike = Pick<Viewer, "id" | "level">;

const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());

export function personIdsOf(recs: readonly MeetingRec[]): string[] {
  const ids = new Set<string>();
  for (const r of recs) {
    ids.add(r.organizerId);
    for (const i of r.invitees) ids.add(i.personId);
    if (r.notesUpdatedBy) ids.add(r.notesUpdatedBy);
    for (const a of r.actionItems) {
      ids.add(a.createdBy);
      if (a.assigneeId) ids.add(a.assigneeId);
    }
  }
  return [...ids];
}

export const isInvited = (rec: MeetingRec, personId: string): boolean => rec.organizerId === personId || rec.invitees.some((i) => i.personId === personId);

/** Organizer, the project's Lead or Overseer, Admins and Superadmins (docs/07-api, Meetings). */
export const canManage = (rec: MeetingRec, who: WhoLike, project: ProjectCtx | null | undefined): boolean =>
  rec.organizerId === who.id || isAdmin(who) || Boolean(project?.canManage);

export function permissionsFor(rec: MeetingRec, who: WhoLike, project: ProjectCtx | null | undefined, nowMs: number): MeetingPermissions {
  const manage = rec.cancelledAt === null && canManage(rec, who, project);
  return {
    canEdit: manage && rec.end > nowMs,
    canCancel: manage && rec.end > nowMs,
    canEditNotes: manage,
    canManageActionItems: manage,
    canRecordAttendance: manage && rec.start <= nowMs,
    canMakeCards: Boolean(project && !project.archived && (project.isMember || isAdmin(who))),
  };
}

export function toSummary(rec: MeetingRec, who: Pick<Viewer, "id"> | null, lk: Lookups): MeetingSummary {
  const project = rec.projectId ? lk.projects.get(rec.projectId) : undefined;
  const series = rec.seriesId ? lk.series.get(rec.seriesId) : undefined;
  return {
    id: rec.id,
    title: rec.title,
    start: new Date(rec.start).toISOString(),
    end: new Date(rec.end).toISOString(),
    kind: rec.kind,
    place: rec.place,
    link: rec.link,
    project: rec.projectId
      ? { id: rec.projectId, name: project?.name ?? "Another project", entityId: project?.entityId ?? ((rec.entityId ?? "solutions") as EntityId) }
      : null,
    entityId: rec.entityId,
    organizer: refOrPlaceholder(lk.refs, rec.organizerId),
    invitees: rec.invitees.map((i) => ({ person: refOrPlaceholder(lk.refs, i.personId), attended: i.attended })),
    status: rec.cancelledAt === null ? "scheduled" : "cancelled",
    cancelledAt: iso(rec.cancelledAt),
    cancelReason: rec.cancelReason,
    isInvited: who ? isInvited(rec, who.id) : false,
    isOrganizer: who ? rec.organizerId === who.id : false,
    series: series ? { id: series.id, recurrence: seriesRule(series), start: new Date(seriesFirst(series).start).toISOString() } : null,
    hasNotes: rec.notes.trim().length > 0,
    openActionItems: rec.actionItems.filter((a) => a.deletedAt === null && a.doneAt === null).length,
  };
}

export function toActionItem(a: ActionRow, lk: Pick<Lookups, "refs" | "cards">): MeetingActionItem {
  return {
    id: a.id,
    text: a.text,
    assignee: a.assigneeId ? refOrPlaceholder(lk.refs, a.assigneeId) : null,
    dueDate: a.dueOn,
    done: a.doneAt !== null,
    doneAt: iso(a.doneAt),
    createdBy: refOrPlaceholder(lk.refs, a.createdBy),
    createdAt: new Date(a.createdAt).toISOString(),
    card: (a.cardId && lk.cards?.get(a.cardId)) || null,
  };
}

export function toMeeting(rec: MeetingRec, who: WhoLike, lk: Lookups, nowMs: number): Meeting {
  const project = rec.projectId ? lk.projects.get(rec.projectId) : undefined;
  return {
    ...toSummary(rec, who, lk),
    agenda: rec.agenda,
    notes: {
      text: rec.notes,
      updatedAt: iso(rec.notesUpdatedAt),
      updatedBy: rec.notesUpdatedBy ? refOrPlaceholder(lk.refs, rec.notesUpdatedBy) : null,
    },
    actionItems: rec.actionItems.filter((a) => a.deletedAt === null).map((a) => toActionItem(a, lk)),
    postedToChannel: rec.postToChannel,
    createdAt: new Date(rec.createdAt).toISOString(),
    updatedAt: new Date(rec.updatedAt).toISOString(),
    permissions: permissionsFor(rec, who, project, nowMs),
  };
}
