import type { EntityId, Meeting, MeetingActionItem, MeetingListQuery, MeetingPermissions, MeetingPlanningOptions, MeetingSummary, Person, PersonRef } from "@big-brain/types";
import { people, personRef, projectSeeds } from "../mock/fixtures";
import { hasLevel, notFound, viewer } from "../mock/transport";
import { ApiError } from "../errors";
import { mockCanMakeCards, mockCardRef } from "./projects";
import { DAY_MS, EXPAND_WEEKS, OCCURRENCE_ID, dhakaWeekBounds, expandOccurrences, ms, occurrenceOn } from "./meetings-helpers";
import { type StoredActionItem, type StoredMeeting, all, byId, clock } from "./meetings-mock-data";

// ---------- Series ----------

export function virtualOccurrence(series: StoredMeeting, date: string): StoredMeeting {
  const occurrence = series.recurrence ? occurrenceOn(series.recurrence, series, date) : null;
  if (!occurrence) notFound("That meeting");
  return {
    ...structuredClone(series),
    id: `${series.id}__${date}`,
    start: occurrence.start,
    end: occurrence.end,
    invitees: series.invitees.map((i) => ({ personId: i.personId, attended: null })),
    notes: { text: "", updatedAt: null, updatedById: null },
    actionItems: [],
    recurrence: null,
    exceptions: {},
    seriesId: series.id,
    occurrenceDate: date,
  };
}

/** Stores a virtual occurrence so it can hold its own notes, items or changes. */
export function materialize(m: StoredMeeting): StoredMeeting {
  if (byId(m.id)) return byId(m.id) as StoredMeeting;
  const series = m.seriesId ? byId(m.seriesId) : undefined;
  if (series && m.occurrenceDate) series.exceptions[m.occurrenceDate] = m.id;
  all().push(m);
  return m;
}

/** Every listable meeting overlapping [from, to): singles, stored occurrences and expanded ones. */
export function instances(from: number, to: number): StoredMeeting[] {
  const out: StoredMeeting[] = [];
  for (const m of all()) {
    if (!m.recurrence) {
      if (ms(m.end) > from && ms(m.start) < to) out.push(m);
      continue;
    }
    if (m.status === "cancelled") continue;
    for (const o of expandOccurrences(m.recurrence, m, { from, to })) {
      if (!m.exceptions[o.date]) out.push(virtualOccurrence(m, o.date));
    }
  }
  return out;
}

/** A meeting, an occurrence, or (for a series id) its next occurrence. */
export function resolve(id: string): StoredMeeting {
  const stored = byId(id);
  if (stored && !stored.recurrence) return stored;
  if (stored?.recurrence) {
    const now = clock();
    const list = instances(ms(stored.start), now + EXPAND_WEEKS * 7 * DAY_MS).filter((m) => m.seriesId === stored.id);
    const next = list.sort((a, b) => ms(a.start) - ms(b.start)).find((m) => ms(m.end) > now) ?? list.at(-1);
    return next ?? notFound("That meeting");
  }
  const match = OCCURRENCE_ID.exec(id);
  const series = match ? byId(match[1] as string) : undefined;
  if (!match || !series?.recurrence) notFound("That meeting");
  const date = match[2] as string;
  const replaced = series.exceptions[date];
  if (replaced) return byId(replaced) ?? notFound("That meeting");
  return virtualOccurrence(series, date);
}

// ---------- Mock rules ----------

export type ProjectRow = (typeof projectSeeds)[number];

export function projectOf(id: string | null): ProjectRow | undefined {
  return id ? projectSeeds.find((p) => p.id === id) : undefined;
}

export function isArchived(project: ProjectRow): boolean {
  return "archived" in project && project.archived === true;
}

export function isMember(project: ProjectRow | undefined, personId: string): boolean {
  return Boolean(project && (project.memberIds as readonly string[]).includes(personId));
}

export function personById(id: string): Person | undefined {
  return people.find((p) => p.id === id);
}

export function isInvited(m: StoredMeeting, personId: string): boolean {
  return m.organizerId === personId || m.invitees.some((i) => i.personId === personId);
}

export function canSee(m: StoredMeeting, who: Person): boolean {
  return hasLevel("admin", who) || isInvited(m, who.id) || isMember(projectOf(m.projectId), who.id);
}

/** Organiser, the project's Lead, Admins and Superadmins (docs/07-api, Meetings). */
export function canManage(m: StoredMeeting, who: Person): boolean {
  return m.organizerId === who.id || projectOf(m.projectId)?.leadId === who.id || hasLevel("admin", who);
}

/** Leads call meetings for their projects; Admins and Superadmins for any project. */
export function canCreateFor(project: ProjectRow, who: Person): boolean {
  if (isArchived(project)) return false;
  return project.leadId === who.id || hasLevel("admin", who);
}

export function permissionsFor(m: StoredMeeting, who: Person): MeetingPermissions {
  const now = clock();
  const live = m.status === "scheduled";
  const manage = live && canManage(m, who);
  return {
    canEdit: manage && ms(m.end) > now,
    canCancel: manage && ms(m.end) > now,
    canEditNotes: manage,
    canManageActionItems: manage,
    canRecordAttendance: manage && ms(m.start) <= now,
    canMakeCards: m.projectId !== null && mockCanMakeCards(m.projectId),
  };
}

export function ref(id: string): PersonRef {
  return personRef(id);
}

export function toSummary(m: StoredMeeting, who: Person): MeetingSummary {
  const project = projectOf(m.projectId);
  const series = m.seriesId ? byId(m.seriesId) : undefined;
  return {
    id: m.id,
    title: m.title,
    start: m.start,
    end: m.end,
    kind: m.kind,
    place: m.place,
    link: m.link,
    project: project ? { id: project.id, name: project.name, entityId: project.entityId as EntityId } : null,
    entityId: m.entityId,
    organizer: ref(m.organizerId),
    invitees: m.invitees.map((i) => ({ person: ref(i.personId), attended: i.attended })),
    status: m.status,
    cancelledAt: m.cancelledAt,
    cancelReason: m.cancelReason,
    isInvited: isInvited(m, who.id),
    isOrganizer: m.organizerId === who.id,
    series: series?.recurrence ? { id: series.id, recurrence: { ...series.recurrence }, start: series.start } : null,
    hasNotes: m.notes.text.trim().length > 0,
    openActionItems: m.actionItems.filter((a) => !a.deletedAt && !a.done).length,
  };
}

export function toActionItem(a: StoredActionItem): MeetingActionItem {
  return {
    id: a.id,
    text: a.text,
    assignee: a.assigneeId ? ref(a.assigneeId) : null,
    dueDate: a.dueDate,
    done: a.done,
    doneAt: a.doneAt,
    createdBy: ref(a.createdById),
    createdAt: a.createdAt,
    card: ((c) => (c ? { id: c.id, reference: c.ref, projectId: c.projectId } : null))(a.cardId ? mockCardRef(a.cardId) : null),
  };
}

export function toMeeting(m: StoredMeeting, who: Person): Meeting {
  return {
    ...toSummary(m, who),
    agenda: m.agenda,
    notes: { text: m.notes.text, updatedAt: m.notes.updatedAt, updatedBy: m.notes.updatedById ? ref(m.notes.updatedById) : null },
    actionItems: m.actionItems.filter((a) => !a.deletedAt).map(toActionItem),
    postedToChannel: m.postedToChannel,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
    permissions: permissionsFor(m, who),
  };
}

export function forbidden(message: string): never {
  throw new ApiError("forbidden", message, 403);
}

/** A meeting the viewer may see (possibly a virtual occurrence), or the API's not-found / forbidden error. */
export function visible(id: string): StoredMeeting {
  const m = resolve(id);
  if (!canSee(m, viewer())) forbidden("This meeting is only open to its invitees and project members.");
  return m;
}

export function sortByStart(list: StoredMeeting[], direction: 1 | -1 = 1): StoredMeeting[] {
  return list.slice().sort((a, b) => direction * (ms(a.start) - ms(b.start)) || a.title.localeCompare(b.title));
}

export function listFor(query: MeetingListQuery): StoredMeeting[] {
  const who = viewer();
  const now = clock();
  const span = EXPAND_WEEKS * 7 * DAY_MS;
  let from: number;
  let to: number;
  if (query.from || query.to) {
    from = query.from ? ms(query.from) : now - span;
    to = query.to ? ms(query.to) : now + span;
  } else if (query.range === "past") {
    [from, to] = [now - span, now];
  } else if (query.range === "week") {
    const week = dhakaWeekBounds(now);
    [from, to] = [week.start.getTime(), week.end.getTime()];
  } else {
    [from, to] = [now, now + span];
  }

  let rows = instances(from, to);
  if (query.projectId) {
    const project = projectOf(query.projectId) ?? notFound("That project");
    if (!isMember(project, who.id) && !hasLevel("admin", who)) forbidden("Only the project's members can see its meetings.");
    rows = rows.filter((m) => m.projectId === project.id);
  } else if (!(query.show === "all" && hasLevel("admin", who))) {
    rows = rows.filter((m) => isInvited(m, who.id));
  }
  if (query.entity && query.entity !== "all" && hasLevel("admin", who)) {
    rows = rows.filter((m) => m.entityId === null || m.entityId === query.entity);
  }
  if (query.range === "past" && !query.from && !query.to) return sortByStart(rows.filter((m) => ms(m.end) <= now), -1);
  if ((query.range ?? "upcoming") === "upcoming" && !query.from && !query.to) rows = rows.filter((m) => ms(m.end) > now);
  return sortByStart(rows);
}

export function planningOptions(who: Person, withLists: boolean): MeetingPlanningOptions {
  const projects = projectSeeds
    .filter((p) => !isArchived(p) && (isMember(p, who.id) || hasLevel("admin", who)))
    .map((p) => ({ id: p.id, name: p.name, entityId: p.entityId as EntityId, memberIds: [...p.memberIds], canCreate: canCreateFor(p, who) }));
  const canCreateWithoutProject = hasLevel("admin", who);
  return {
    canCreate: canCreateWithoutProject || projects.some((p) => p.canCreate),
    canCreateWithoutProject,
    projects: withLists ? projects : [],
    people: withLists ? people.filter((p) => p.status === "active").map((p) => ref(p.id)) : [],
  };
}
