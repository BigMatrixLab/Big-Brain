import { schema } from "@big-brain/db";
import { all, type StoredMeeting } from "@big-brain/api-client/modules/meetings";
import { seedRows, type ModuleSeed } from "../../seed/types";
import { kindToDb } from "./types";

const ms = (iso: string | null): number | null => (iso ? Date.parse(iso) : null);

// Demo data for the meetings module: the api-client mock's meetings (same ids: series like
// mtg_sync, occurrences like mtg_monsoon_call__2026-11-11, invitees, notes, action items, attendance),
// placed relative to the fixtures' "now" (Wed 18 Nov 2026, 10:30 Dhaka).
export const seed: ModuleSeed = async () => {
  const stored = all();
  const templates = stored.filter((m) => m.recurrence !== null);
  const meetings = stored.filter((m) => m.recurrence === null);

  const seriesRows = templates.map((m: StoredMeeting) => {
    const rule = m.recurrence as NonNullable<StoredMeeting["recurrence"]>;
    return {
      id: m.id,
      projectId: m.projectId,
      entityId: m.entityId,
      organizerId: m.organizerId,
      frequency: rule.frequency,
      interval: rule.interval,
      untilOn: rule.until,
      count: rule.count,
      firstStartsAt: Date.parse(m.start),
      firstEndsAt: Date.parse(m.end),
      title: m.title,
      agenda: m.agenda,
      kind: kindToDb(m.kind),
      place: m.place,
      link: m.link,
      postToChannel: m.postedToChannel,
      inviteeIds: m.invitees.map((i) => i.personId),
      endedAt: m.status === "cancelled" ? ms(m.cancelledAt) : null,
      endedBy: m.status === "cancelled" ? m.organizerId : null,
      createdAt: Date.parse(m.createdAt),
      updatedAt: Date.parse(m.updatedAt),
    };
  });

  const meetingRows = meetings.map((m) => ({
    id: m.id,
    projectId: m.projectId,
    entityId: m.entityId,
    seriesId: m.seriesId,
    occurrenceOn: m.occurrenceDate,
    title: m.title,
    agenda: m.agenda,
    startsAt: Date.parse(m.start),
    endsAt: Date.parse(m.end),
    kind: kindToDb(m.kind),
    place: m.place,
    link: m.link,
    audience: "specific" as const,
    organizerId: m.organizerId,
    postToChannel: m.postedToChannel,
    notes: m.notes.text,
    notesUpdatedAt: ms(m.notes.updatedAt),
    notesUpdatedBy: m.notes.updatedById,
    cancelledAt: ms(m.cancelledAt),
    cancelledBy: m.status === "cancelled" ? m.organizerId : null,
    cancelReason: m.cancelReason,
    createdAt: Date.parse(m.createdAt),
    updatedAt: Date.parse(m.updatedAt),
  }));

  const inviteeRows = meetings.flatMap((m) =>
    m.invitees.map((i) => ({
      meetingId: m.id,
      userId: i.personId,
      attended: i.attended,
      attendanceRecordedBy: i.attended === null ? null : m.organizerId,
      attendanceRecordedAt: i.attended === null ? null : Date.parse(m.end),
    })),
  );

  const itemRows = meetings.flatMap((m) =>
    m.actionItems.map((a, index) => ({
      id: `mai_${m.id}_${index + 1}`,
      meetingId: m.id,
      text: a.text,
      assigneeId: a.assigneeId,
      dueOn: a.dueDate,
      doneAt: ms(a.doneAt),
      doneBy: a.doneAt ? (a.assigneeId ?? a.createdById) : null,
      position: String(index + 1).padStart(6, "0"),
      createdBy: a.createdById,
      createdAt: Date.parse(a.createdAt),
      updatedAt: Date.parse(a.doneAt ?? a.createdAt),
      deletedAt: ms(a.deletedAt),
      deletedBy: a.deletedAt ? a.createdById : null,
    })),
  );

  return [
    seedRows(schema.meetingSeries, seriesRows),
    seedRows(schema.meetings, meetingRows),
    seedRows(schema.meetingInvitees, inviteeRows),
    seedRows(schema.meetingActionItems, itemRows),
  ];
};
