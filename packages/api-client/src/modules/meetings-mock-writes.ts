import type { EntityId, Meeting, MeetingInput, MeetingKind, MeetingRecurrence, MeetingScope, Person } from "@big-brain/types";
import { dhakaDayKey } from "@big-brain/shared";
import { conflict, hasLevel, invalid, newId, notFound, viewer } from "../mock/transport";
import { DAY, HOUR, HTTP_URL, addDays, expandOccurrences, ms, recurrenceProblem } from "./meetings-helpers";
import { type StoredActionItem, type StoredMeeting, all, at, byId, clock, item, weekly } from "./meetings-mock-data";
import { type ProjectRow, canCreateFor, canManage, forbidden, isInvited, isMember, materialize, permissionsFor, personById, projectOf, toMeeting, visible } from "./meetings-mock-views";

// ---------- Validation ----------

export interface CleanInput {
  title: string;
  start: string;
  end: string;
  kind: MeetingKind;
  place: string | null;
  link: string | null;
  project: ProjectRow | undefined;
  inviteeIds: string[];
  agenda: string;
  entityId: EntityId | null;
  postToChannel: boolean;
  /** Undefined when the input did not mention it. */
  recurrence: MeetingRecurrence | null | undefined;
}

export function validateInput(input: MeetingInput, who: Person, existing?: StoredMeeting): CleanInput {
  const fields: Record<string, string> = {};
  const title = (input.title ?? "").trim();
  if (!title) fields.title = "Enter a title, for example \"Scriptor weekly sync\".";
  else if (title.length > 120) fields.title = "Keep the title under 120 characters.";

  const start = ms(input.start);
  const end = ms(input.end);
  if (Number.isNaN(start)) fields.start = "Choose a date and start time.";
  else if (Number.isNaN(end) || end <= start) fields.end = "Choose an end time after the start time.";
  else if (end - start > 12 * HOUR) fields.end = "Keep a meeting under 12 hours.";
  const startChanged = !existing || existing.start !== input.start;
  if (!fields.start && startChanged && start < clock()) fields.start = "Choose a start time later than now.";

  const kind: MeetingKind = input.kind === "in-person" ? "in-person" : "online";
  const link = (input.link ?? "").trim();
  const place = (input.place ?? "").trim();
  if (kind === "online" && !HTTP_URL.test(link)) fields.link = "Paste the meeting link, starting with https://.";
  if (kind === "in-person" && !place) fields.place = "Enter the room or address.";

  const project = input.projectId ? projectOf(input.projectId) : undefined;
  if (input.projectId && !project) fields.projectId = "Choose one of your projects.";
  if (project && !canCreateFor(project, who) && existing?.projectId !== project.id) {
    forbidden("Only the project's Leads and Overseer, Admins and Superadmins can call its meetings.");
  }
  if (!input.projectId && !hasLevel("admin", who) && !existing) {
    forbidden("Choose a project. Only Admins and Superadmins can call a meeting outside a project.");
  }

  const organizerId = existing?.organizerId ?? who.id;
  const inviteeIds = [...new Set(input.inviteeIds ?? [])].filter((id) => id !== organizerId);
  if (inviteeIds.length === 0) fields.inviteeIds = "Invite at least one person.";
  for (const id of inviteeIds) {
    const person = personById(id);
    if (!person || person.status !== "active") {
      fields.inviteeIds = "Someone in the list can no longer be invited. Remove them and try again.";
      break;
    }
    if (project && !isMember(project, id) && !hasLevel("admin", person)) {
      fields.inviteeIds = `${person.name} is not in ${project.name}. Add them to the project first.`;
      break;
    }
  }

  const agenda = (input.agenda ?? "").trim();
  if (agenda.length > 4000) fields.agenda = "Keep the agenda under 4,000 characters.";

  if (input.recurrence && !Number.isNaN(start)) {
    const problem = recurrenceProblem(input.recurrence, dhakaDayKey(start));
    if (problem) fields.recurrence = problem;
  }

  if (Object.keys(fields).length > 0) invalid("Check the highlighted fields.", { fields });

  return {
    title,
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    kind,
    place: kind === "in-person" ? place : null,
    link: kind === "online" ? link : null,
    project,
    inviteeIds,
    agenda,
    entityId: project ? (project.entityId as EntityId) : (input.entityId ?? null),
    postToChannel: Boolean(project && input.postToChannel),
    recurrence: input.recurrence === undefined ? undefined : input.recurrence ? { ...input.recurrence } : null,
  };
}

/** Copies the edited fields onto a stored meeting or series template. Attendance is kept for people still invited. */
export function apply(m: StoredMeeting, clean: CleanInput, now: string): void {
  const kept = new Map(m.invitees.map((i) => [i.personId, i]));
  m.title = clean.title;
  m.start = clean.start;
  m.end = clean.end;
  m.kind = clean.kind;
  m.place = clean.place;
  m.link = clean.link;
  m.projectId = clean.project?.id ?? null;
  m.entityId = clean.entityId;
  m.agenda = clean.agenda;
  m.postedToChannel = clean.postToChannel;
  m.invitees = clean.inviteeIds.map((personId) => kept.get(personId) ?? { personId, attended: null });
  m.updatedAt = now;
}

/** A new single meeting (no rule) or series template, from edited fields starting at `clean.start`. */
export function newRecord(clean: CleanInput, rule: MeetingRecurrence | null, organizerId: string, now: string, id = newId(rule ? "mts" : "mtg")): StoredMeeting {
  const series: StoredMeeting = {
    id,
    title: "",
    start: clean.start,
    end: clean.end,
    kind: clean.kind,
    place: null,
    link: null,
    projectId: null,
    entityId: null,
    organizerId,
    invitees: [],
    agenda: "",
    notes: { text: "", updatedAt: null, updatedById: null },
    actionItems: [],
    status: "scheduled",
    cancelledAt: null,
    cancelReason: null,
    postedToChannel: false,
    createdAt: now,
    updatedAt: now,
    recurrence: rule,
    exceptions: {},
    seriesId: null,
    occurrenceDate: null,
  };
  apply(series, clean, now);
  all().push(series);
  return series;
}

/** Ends a series the day before `date`. Ending before its first day cancels it. */
export function endSeriesBefore(series: StoredMeeting, date: string): void {
  if (!series.recurrence) return;
  if (date <= dhakaDayKey(series.start)) {
    series.status = "cancelled";
    return;
  }
  series.recurrence = { ...series.recurrence, until: addDays(date, -1), count: null };
}

export function editable(id: string): StoredMeeting {
  const m = visible(id);
  if (!canManage(m, viewer())) forbidden("Only the organiser, the project's Leads and Admins can change this meeting.");
  if (m.status === "cancelled") conflict("This meeting was cancelled. Create a new one instead.");
  if (ms(m.end) <= clock()) conflict("This meeting has ended and can no longer be changed.");
  return m;
}

export function notesWriter(id: string, what: string): StoredMeeting {
  const m = visible(id);
  if (!permissionsFor(m, viewer()).canEditNotes) forbidden(`Only the organiser, the project's Leads and Admins can change ${what}.`);
  return m;
}

export function findItem(m: StoredMeeting, itemId: string): StoredActionItem {
  return m.actionItems.find((a) => a.id === itemId) ?? notFound("That action item");
}

export function checkAssignee(m: StoredMeeting, assigneeId: string | null | undefined): void {
  if (assigneeId && !isInvited(m, assigneeId)) invalid("Assign it to someone invited to the meeting.", { fields: { assigneeId: "Choose an invitee." } });
}

export function checkDueDate(dueDate: string | null | undefined): void {
  if (dueDate && !DAY.test(dueDate)) invalid("Choose a due date.", { fields: { dueDate: "Choose a due date." } });
}

export function mergeInput(patch: Partial<MeetingInput>, m: StoredMeeting): MeetingInput {
  return {
    title: patch.title ?? m.title,
    start: patch.start ?? m.start,
    end: patch.end ?? m.end,
    kind: patch.kind ?? m.kind,
    place: patch.place ?? m.place ?? undefined,
    link: patch.link ?? m.link ?? undefined,
    projectId: patch.projectId !== undefined ? patch.projectId : (m.projectId ?? undefined),
    inviteeIds: patch.inviteeIds ?? m.invitees.map((i) => i.personId),
    agenda: patch.agenda ?? m.agenda,
    entityId: patch.entityId !== undefined ? patch.entityId : m.entityId,
    postToChannel: patch.postToChannel ?? m.postedToChannel,
    recurrence: patch.recurrence,
  };
}

export function updateMeeting(id: string, patch: Partial<MeetingInput>, scope: MeetingScope): Meeting {
  const who = viewer();
  const target = editable(id);
  const clean = validateInput(mergeInput(patch, target), who, target);
  const now = new Date(clock()).toISOString();
  const series = target.seriesId ? byId(target.seriesId) : undefined;

  // A single meeting: edit it, and start a series from it when a rule is given.
  if (!series?.recurrence) {
    apply(target, clean, now);
    if (clean.recurrence) {
      const created = newRecord(clean, clean.recurrence, target.organizerId, now);
      created.exceptions[dhakaDayKey(clean.start)] = target.id;
      target.seriesId = created.id;
      target.occurrenceDate = dhakaDayKey(clean.start);
    }
    return toMeeting(target, who);
  }

  const date = target.occurrenceDate as string;
  const m = materialize(target);
  apply(m, clean, now);
  if (scope === "this") return toMeeting(m, who);

  // This and following.
  const rule = clean.recurrence === undefined ? series.recurrence : clean.recurrence;
  const firstDay = dhakaDayKey(series.start);
  if (rule === null) {
    endSeriesBefore(series, date);
    delete series.exceptions[date];
    m.seriesId = null;
    m.occurrenceDate = null;
    return toMeeting(m, who);
  }
  if (date === firstDay) {
    apply(series, clean, now);
    series.recurrence = { ...rule };
    return toMeeting(m, who);
  }
  const before = expandOccurrences(series.recurrence, series, { from: ms(series.start), to: ms(target.start) }).filter((o) => o.date < date).length;
  const remaining = clean.recurrence === undefined && rule.count !== null ? { ...rule, count: Math.max(rule.count - before, 1) } : { ...rule };
  endSeriesBefore(series, date);
  const next = newRecord(clean, remaining, series.organizerId, now);
  for (const [day, meetingId] of Object.entries(series.exceptions)) {
    if (day < date) continue;
    next.exceptions[day] = meetingId;
    delete series.exceptions[day];
    const moved = byId(meetingId);
    if (moved) moved.seriesId = next.id;
  }
  return toMeeting(m, who);
}

export function cancelMeeting(id: string, reason: string | undefined, scope: MeetingScope): Meeting {
  const who = viewer();
  const target = visible(id);
  if (!canManage(target, who)) forbidden("Only the organiser, the project's Leads and Admins can cancel this meeting.");
  if (target.status === "cancelled") conflict("This meeting is already cancelled.");
  if (ms(target.end) <= clock()) conflict("This meeting has ended and can no longer be cancelled.");
  const text = (reason ?? "").trim();
  if (text.length > 500) invalid("Keep the reason under 500 characters.", { fields: { reason: "Keep it under 500 characters." } });
  const now = new Date(clock()).toISOString();
  const cancel = (m: StoredMeeting) => {
    m.status = "cancelled";
    m.cancelledAt = now;
    m.cancelReason = text || null;
    m.updatedAt = now;
  };
  const m = materialize(target);
  cancel(m);
  const series = m.seriesId ? byId(m.seriesId) : undefined;
  if (scope === "following" && series?.recurrence && m.occurrenceDate) {
    const date = m.occurrenceDate;
    endSeriesBefore(series, date);
    for (const [day, meetingId] of Object.entries(series.exceptions)) {
      const later = byId(meetingId);
      if (day > date && later && later.status === "scheduled" && ms(later.end) > clock()) cancel(later);
    }
  }
  return toMeeting(m, who);
}
