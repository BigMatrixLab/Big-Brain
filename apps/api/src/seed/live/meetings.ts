import { schema } from "@big-brain/db";
import { projectSeeds } from "@big-brain/api-client/mock/fixtures";
import { seedRows, type ModuleSeed, type SeedContext } from "../types";
import { clock } from "./clock";

const MEET = (code: string) => `https://meet.google.com/${code}`;

interface MeetingSpec {
  id: string;
  title: string;
  /** Days from today (negative = already happened). */
  day: number;
  from: string;
  to: string;
  kind: "online" | "in_person";
  where: string;
  project?: (typeof projectSeeds)[number]["id"];
  entity?: "solutions" | "lab" | null;
  organizer: string;
  /** Everyone invited except the organizer. */
  invitees: string[];
  agenda?: string;
  notes?: string;
  /** Who came, for a meeting that has happened. */
  came?: string[];
  items?: [text: string, assignee: string | null, due: number | null, done: boolean][];
  cancelled?: string;
  /** Starts about 90 minutes from when the data is loaded (`from` and `to` are ignored). */
  soon?: boolean;
}

/** Meetings from yesterday to next week: today's, the next days', a few with notes, one cancelled. */
const MEETINGS: MeetingSpec[] = [
  {
    id: "mtg_live_product_sync", title: "Product sync", day: 0, from: "15:00", to: "16:00", soon: true, kind: "online", where: MEET("prd-syn-cnc"),
    organizer: "usr_tanvir", invitees: ["usr_farhan", "usr_rafi", "usr_sadia"], entity: null,
    agenda: "Roadmap for December.\nHiring plan for the first quarter.\nAnything blocked.",
  },
  {
    id: "mtg_live_ledger_review", title: "Ledger Mobile sprint review", day: 1, from: "10:00", to: "11:00", kind: "in_person", where: "Company meeting room",
    project: "prj_ledger", organizer: "usr_rafi", invitees: ["usr_tanvir", "usr_misbah", "usr_karim"],
    agenda: "Demo the budget screen and the over-budget state.\nDecide what ships before the year-end break.",
  },
  {
    id: "mtg_live_monsoon_plan", title: "Second field test planning", day: 2, from: "11:30", to: "12:30", kind: "online", where: MEET("mns-fld-pln"),
    project: "prj_monsoon", organizer: "usr_ayesha", invitees: ["usr_tanvir", "usr_nadia", "usr_tahmina", "usr_rafi"],
    agenda: "Stations and dates.\nTransport and battery order.\nWho goes to Sylhet.",
  },
  {
    id: "mtg_live_leadership", title: "Weekly leadership sync", day: 3, from: "09:30", to: "10:15", kind: "in_person", where: "Main office, meeting room 2",
    organizer: "usr_tanvir", invitees: ["usr_monir", "usr_farhan", "usr_rafi", "usr_sadia"], entity: null,
    agenda: "Numbers for the week.\nPeople and leave.\nFunding calls closing this month.",
  },
  {
    id: "mtg_live_nlp_review", title: "Annotation guidelines v2 review", day: 4, from: "14:00", to: "15:00", kind: "in_person", where: "Lab, room 2",
    project: "prj_bangla_nlp", organizer: "usr_tahmina", invitees: ["usr_tanvir", "usr_nadia", "usr_ayesha"],
    agenda: "Walk through the 14 new code-mixed examples.\nAgree the tags before batch 10.",
  },
  {
    id: "mtg_live_vendor_demo", title: "Vendor demo: field data loggers", day: 5, from: "13:00", to: "14:00", kind: "online", where: MEET("vnd-dmo-lgr"),
    project: "prj_monsoon", organizer: "usr_ayesha", invitees: ["usr_nadia", "usr_tahmina"],
    cancelled: "The vendor moved the demo to January. We will reschedule then.",
  },
  {
    id: "mtg_live_planning", title: "Year-end planning", day: 9, from: "11:00", to: "12:30", kind: "in_person", where: "Main office, ground floor hall",
    organizer: "usr_monir", invitees: ["usr_tanvir", "usr_farhan", "usr_rafi", "usr_sadia", "usr_ayesha", "usr_tahmina"], entity: null,
    agenda: "What shipped this year.\nGoals for the first quarter.\nBudget for Company and Lab.",
  },
  {
    id: "mtg_live_scr_review_past", title: "Scriptor sprint review", day: -3, from: "15:00", to: "16:00", kind: "online", where: MEET("scr-rvw-kqx"),
    project: "prj_scriptor", organizer: "usr_farhan", invitees: ["usr_misbah", "usr_imran", "usr_karim", "usr_rafi", "usr_tanvir"],
    agenda: "Demo the sprint's work.\nPick the next sprint's goal.",
    came: ["usr_misbah", "usr_imran", "usr_rafi", "usr_tanvir"],
    notes: "Demoed the table of contents block and the PDF table fix.\nTable page breaks now work in PDF export.\nRelease notes go to Tanvir for approval.\nNext sprint goal: comment threads on selected text.",
    items: [
      ["Send the release notes to Tanvir for approval", "usr_farhan", -1, true],
      ["Fix the toolbar overflow on tablets", "usr_misbah", -2, false],
      ["Write the comment threads plan", "usr_imran", 5, false],
    ],
  },
  {
    id: "mtg_live_budget_checkin", title: "Budget check-in", day: -1, from: "10:00", to: "10:45", kind: "in_person", where: "Main office, meeting room 2",
    organizer: "usr_tanvir", invitees: ["usr_sadia", "usr_rafi"], entity: null,
    agenda: "Spending by project this month.\nRequests waiting for approval.",
    came: ["usr_sadia", "usr_rafi"],
    notes: "Spending is on plan for Scriptor and Ledger Mobile.\nMonsoon Sensors is 9% over on equipment because of the new battery packs.\nFive expense requests are waiting; Tanvir to clear them this week.",
    items: [["Clear the waiting expense requests", "usr_tanvir", 2, false]],
  },
];

export const meetings: ModuleSeed = async (ctx: SeedContext) => {
  const { at: atRaw, ago, dayKey, workday, workdayBefore } = clock(ctx);
  // Meetings sit on working days (Sunday to Thursday): later ones move forward, earlier ones back.
  const place = (day: number): number => (day === 0 ? 0 : day > 0 ? workday(day) : workdayBefore(day));
  const at = (day: number, hhmm: string): number => atRaw(place(day), hhmm);
  // "Soon": about 90 minutes from now, on a quarter hour, so today's meeting is still ahead when the data is loaded.
  const soon = Math.ceil((ctx.now + 90 * 60_000) / 900_000) * 900_000;

  const rows: (typeof schema.meetings.$inferInsert)[] = [];
  const invitees: (typeof schema.meetingInvitees.$inferInsert)[] = [];
  const items: (typeof schema.meetingActionItems.$inferInsert)[] = [];

  for (const m of MEETINGS) {
    const project = m.project ? projectSeeds.find((p) => p.id === m.project) : undefined;
    const starts = m.soon ? soon : at(m.day, m.from);
    const ends = m.soon ? soon + 60 * 60_000 : at(m.day, m.to);
    const notesAt = m.notes ? ends + 30 * 60_000 : null;
    const cancelledAt = m.cancelled ? ago(30) : null;
    rows.push({
      id: m.id,
      projectId: project?.id ?? null,
      entityId: project ? project.entityId : (m.entity ?? null),
      seriesId: null,
      occurrenceOn: null,
      title: m.title,
      agenda: m.agenda ?? "",
      startsAt: starts,
      endsAt: ends,
      kind: m.kind,
      place: m.kind === "in_person" ? m.where : null,
      link: m.kind === "online" ? m.where : null,
      audience: "specific",
      organizerId: m.organizer,
      postToChannel: false,
      notes: m.notes ?? "",
      notesUpdatedAt: notesAt,
      notesUpdatedBy: m.notes ? m.organizer : null,
      cancelledAt,
      cancelledBy: m.cancelled ? m.organizer : null,
      cancelReason: m.cancelled ?? null,
      createdAt: ago(24 * 6),
      updatedAt: cancelledAt ?? notesAt ?? ago(24 * 6),
    });
    for (const userId of m.invitees) {
      const attended = m.came ? m.came.includes(userId) : null;
      invitees.push({
        meetingId: m.id,
        userId,
        attended,
        attendanceRecordedBy: attended === null ? null : m.organizer,
        attendanceRecordedAt: attended === null ? null : ends + 20 * 60_000,
      });
    }
    (m.items ?? []).forEach(([text, assignee, due, done], i) =>
      items.push({
        id: `mai_${m.id}_${i + 1}`,
        meetingId: m.id,
        text,
        assigneeId: assignee,
        dueOn: due === null ? null : dayKey(due),
        doneAt: done ? ends + 24 * 3_600_000 : null,
        doneBy: done ? assignee : null,
        cardId: null,
        position: String(i + 1).padStart(6, "0"),
        createdBy: m.organizer,
        createdAt: ends + 30 * 60_000,
        updatedAt: ends + 30 * 60_000,
        deletedAt: null,
        deletedBy: null,
      }),
    );
  }

  // A weekly stand-up that started two weeks ago, so this week and the next have occurrences.
  const series: (typeof schema.meetingSeries.$inferInsert)[] = [
    {
      id: "mtg_live_standup",
      projectId: "prj_scriptor",
      entityId: "solutions",
      organizerId: "usr_farhan",
      frequency: "weekly",
      interval: 1,
      untilOn: null,
      count: null,
      firstStartsAt: atRaw(workdayBefore(-14), "09:30"),
      firstEndsAt: atRaw(workdayBefore(-14), "09:45"),
      title: "Scriptor weekly stand-up",
      agenda: "What you did, what you do next, what blocks you.",
      kind: "online",
      place: null,
      link: MEET("scr-std-up"),
      postToChannel: false,
      inviteeIds: ["usr_misbah", "usr_imran", "usr_karim", "usr_tanvir"],
      endedAt: null,
      endedBy: null,
      createdAt: ago(24 * 20),
      updatedAt: ago(24 * 20),
    },
    {
      id: "mtg_live_lab_sync",
      projectId: null,
      entityId: "lab",
      organizerId: "usr_rafi",
      frequency: "weekly",
      interval: 2,
      untilOn: null,
      count: null,
      firstStartsAt: atRaw(workdayBefore(-12), "10:00"),
      firstEndsAt: atRaw(workdayBefore(-12), "11:00"),
      title: "Lab research sync",
      agenda: "Short updates from each project.\nShared equipment bookings.",
      kind: "online",
      place: null,
      link: MEET("lab-rsc-snc"),
      postToChannel: false,
      inviteeIds: ["usr_ayesha", "usr_tahmina", "usr_nadia", "usr_monir", "usr_tanvir"],
      endedAt: null,
      endedBy: null,
      createdAt: ago(24 * 30),
      updatedAt: ago(24 * 30),
    },
  ];

  return [seedRows(schema.meetingSeries, series), seedRows(schema.meetings, rows), seedRows(schema.meetingInvitees, invitees), seedRows(schema.meetingActionItems, items)];
};
