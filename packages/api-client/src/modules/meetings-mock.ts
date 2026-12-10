import type { MeetingSummary, PersonMeetings } from "@big-brain/types";
import { people } from "../mock/fixtures";
import { conflict, invalid, mockList, mockRead, mockWrite, newId, notFound, viewer } from "../mock/transport";
import { mockMeetingCards } from "./meetings-cards";
import type { MeetingsApi } from "./meetings";
import { DAY_MS, EXPAND_WEEKS, findConflicts, ms } from "./meetings-helpers";
import { type StoredActionItem, clock, item } from "./meetings-mock-data";
import { canManage, canSee, forbidden, instances, isInvited, listFor, materialize, permissionsFor, planningOptions, ref, resolve, sortByStart, toActionItem, toMeeting, toSummary, visible } from "./meetings-mock-views";
import { cancelMeeting, checkAssignee, checkDueDate, findItem, newRecord, notesWriter, updateMeeting, validateInput } from "./meetings-mock-writes";

// ---------- Mock ----------

export function mockMeetingsApi(): MeetingsApi {
  const posters = new Map<string, { html: string; updatedAt: string }>();
  const keyOf = (id: string) => visible(id).seriesId ?? visible(id).id;
  return {
    ...mockMeetingCards((id) => {
      const m = visible(id);
      return { id: m.id, title: m.title, projectId: m.projectId, items: materialize(m).actionItems };
    }),
    list: (query = {}) =>
      mockList(
        () => {
          const who = viewer();
          return listFor(query).map((m) => toSummary(m, who));
        },
        () => [],
      ),

    get: (id) => mockRead(() => toMeeting(visible(id), viewer())),

    create: (input) =>
      mockWrite(() => {
        const who = viewer();
        const clean = validateInput(input, who);
        const now = new Date(clock()).toISOString();
        const record = newRecord(clean, clean.recurrence ?? null, who.id, now);
        // A series opens on its first occurrence.
        return toMeeting(record.recurrence ? resolve(record.id) : record, who);
      }),

    update: (id, patch, scope = "this") => mockWrite(() => updateMeeting(id, patch, scope)),

    cancel: (id, reason, scope = "this") => mockWrite(() => cancelMeeting(id, reason, scope)),

    saveNotes: (id, text) =>
      mockWrite(() => {
        const who = viewer();
        const m = materialize(notesWriter(id, "the notes"));
        if (text.length > 20_000) invalid("Keep the notes under 20,000 characters.", { fields: { notes: "Shorten the notes." } });
        m.notes = { text, updatedAt: new Date(clock()).toISOString(), updatedById: who.id };
        return { text, updatedAt: m.notes.updatedAt, updatedBy: ref(who.id) };
      }),

    poster: (id) =>
      mockWrite(() => {
        const row = posters.get(keyOf(id));
        return { html: row?.html ?? null, updatedAt: row?.updatedAt ?? null };
      }),

    savePoster: (id, html) =>
      mockWrite(() => {
        notesWriter(id, "the poster");
        if (html.length < 20 || html.length > 400_000) invalid("Choose the HTML file the AI made, under 400 KB.", { fields: { html: "Choose a valid poster file." } });
        const row = { html, updatedAt: new Date(clock()).toISOString() };
        posters.set(keyOf(id), row);
        return row;
      }),

    removePoster: (id) =>
      mockWrite(() => {
        notesWriter(id, "the poster");
        posters.delete(keyOf(id));
      }),

    addActionItem: (id, input) =>
      mockWrite(() => {
        const who = viewer();
        const m = materialize(notesWriter(id, "the action items"));
        const text = (input.text ?? "").trim();
        if (!text) invalid("Write what needs doing.", { fields: { text: "Write what needs doing." } });
        if (text.length > 300) invalid("Keep it under 300 characters.", { fields: { text: "Keep it under 300 characters." } });
        checkAssignee(m, input.assigneeId);
        checkDueDate(input.dueDate);
        const row: StoredActionItem = {
          id: newId("mai"),
          text,
          assigneeId: input.assigneeId ?? null,
          dueDate: input.dueDate ?? null,
          done: false,
          doneAt: null,
          createdById: who.id,
          createdAt: new Date(clock()).toISOString(),
          deletedAt: null,
          cardId: null,
        };
        m.actionItems.push(row);
        return toActionItem(row);
      }),

    updateActionItem: (id, itemId, patch) =>
      mockWrite(() => {
        const who = viewer();
        const m = visible(id);
        const row = findItem(m, itemId);
        if (row.deletedAt) notFound("That action item");
        const editor = permissionsFor(m, who).canManageActionItems;
        const ownCheck = row.assigneeId === who.id && Object.keys(patch).every((key) => key === "done") && m.status === "scheduled";
        if (!editor && !ownCheck) forbidden("Only the organiser, the project's Leads and Admins can change this action item. Assignees can check off their own.");
        if (patch.text !== undefined) {
          const text = patch.text.trim();
          if (!text) invalid("Write what needs doing.", { fields: { text: "Write what needs doing." } });
          row.text = text;
        }
        if (patch.assigneeId !== undefined) {
          checkAssignee(m, patch.assigneeId);
          row.assigneeId = patch.assigneeId;
        }
        if (patch.dueDate !== undefined) {
          checkDueDate(patch.dueDate);
          row.dueDate = patch.dueDate;
        }
        if (patch.done !== undefined) {
          row.done = patch.done;
          row.doneAt = patch.done ? new Date(clock()).toISOString() : null;
        }
        return toActionItem(row);
      }),

    removeActionItem: (id, itemId) =>
      mockWrite(() => {
        const row = findItem(notesWriter(id, "the action items"), itemId);
        row.deletedAt = new Date(clock()).toISOString();
      }),

    restoreActionItem: (id, itemId) =>
      mockWrite(() => {
        const row = findItem(notesWriter(id, "the action items"), itemId);
        row.deletedAt = null;
        return toActionItem(row);
      }),

    setAttendance: (id, attendedIds) =>
      mockWrite(() => {
        const who = viewer();
        const target = visible(id);
        if (!permissionsFor(target, who).canRecordAttendance) {
          if (!canManage(target, who)) forbidden("Only the organiser can record attendance.");
          conflict("Attendance can be recorded once the meeting has started.");
        }
        const m = materialize(target);
        const came = new Set(attendedIds);
        for (const i of m.invitees) i.attended = came.has(i.personId);
        return toMeeting(m, who);
      }),

    options: () =>
      mockList(
        () => planningOptions(viewer(), true),
        () => planningOptions(viewer(), false),
      ),

    busy: (query) =>
      mockList(
        () => {
          const who = viewer();
          if (!planningOptions(who, false).canCreate) forbidden("Only people who can call meetings can check who is free.");
          if (Number.isNaN(ms(query.start)) || Number.isNaN(ms(query.end))) invalid("Choose a start and end time.");
          const rows = instances(ms(query.start), ms(query.end)).filter((m) => m.status === "scheduled");
          const slots = rows.map((m) => ({ meetingId: m.id, start: m.start, end: m.end, personIds: [m.organizerId, ...m.invitees.map((i) => i.personId)] }));
          const byMeeting = new Map(rows.map((m) => [m.id, m]));
          return findConflicts(slots, query).map(({ personId, slot }) => {
            const other = byMeeting.get(slot.meetingId);
            return { person: ref(personId), start: slot.start, end: slot.end, title: other && canSee(other, who) ? other.title : null };
          });
        },
        () => [],
      ),
  };
}

/**
 * Mock side of the profile Meetings tab: what a person organises or is invited to that the viewer may see,
 * upcoming and over the last 30 days. Permissions are the hub's job; this only reads.
 */
export function mockMeetingsOfPerson(personId: string): PersonMeetings {
  const who = viewer();
  const now = clock();
  const rows = instances(now - 30 * DAY_MS, now + EXPAND_WEEKS * 7 * DAY_MS).filter((m) => isInvited(m, personId) && canSee(m, who));
  const upcoming = sortByStart(rows.filter((m) => ms(m.end) > now && m.status === "scheduled"), 1);
  const recent = sortByStart(rows.filter((m) => ms(m.start) <= now && (ms(m.end) <= now || m.status !== "scheduled")), -1);
  return { upcoming: upcoming.map((m) => toSummary(m, who)), recent: recent.map((m) => toSummary(m, who)) };
}

/** Mock side of offboarding: the meetings and series a person organises that have not ended, soonest first. */
export function mockOrganisedMeetings(personId: string): { id: string; series: boolean; summary: MeetingSummary }[] {
  const who = viewer();
  const now = clock();
  const rows = sortByStart(instances(now, now + EXPAND_WEEKS * 7 * DAY_MS).filter((m) => m.organizerId === personId && m.status === "scheduled" && ms(m.end) > now), 1);
  const seen = new Set<string>();
  const out: { id: string; series: boolean; summary: MeetingSummary }[] = [];
  for (const m of rows) {
    const key = m.seriesId ?? m.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: m.id, series: Boolean(m.seriesId), summary: toSummary(m, who) });
  }
  return out;
}
