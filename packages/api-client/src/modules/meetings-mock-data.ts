import type { EntityId, MeetingKind, MeetingRecurrence, MeetingStatus } from "@big-brain/types";
import { dhakaDayKey, dhakaToUtc } from "@big-brain/shared";
import { FIXTURE_NOW, hoursFromNow, projectSeeds, type ProjectSeed } from "../mock/fixtures";
import { newId } from "../mock/transport";
import { type Instant, ms } from "./meetings-helpers";
import { materialize, virtualOccurrence } from "./meetings-mock-views";

// ---------- Mock state ----------

export interface StoredInvitee {
  personId: string;
  attended: boolean | null;
}

export interface StoredActionItem {
  id: string;
  text: string;
  assigneeId: string | null;
  dueDate: string | null;
  done: boolean;
  doneAt: string | null;
  createdById: string;
  createdAt: string;
  deletedAt: string | null;
  /** The card this item became. */
  cardId: string | null;
}

/**
 * A single meeting, a materialized occurrence of a series (`seriesId` and
 * `occurrenceDate` set), or a series template (`recurrence` set). Templates
 * are never listed; they expand into virtual occurrences, which become stored
 * meetings ("exceptions") the first time someone writes to them.
 */
export interface StoredMeeting {
  id: string;
  title: string;
  start: string;
  end: string;
  kind: MeetingKind;
  place: string | null;
  link: string | null;
  projectId: string | null;
  entityId: EntityId | null;
  organizerId: string;
  invitees: StoredInvitee[];
  agenda: string;
  notes: { text: string; updatedAt: string | null; updatedById: string | null };
  actionItems: StoredActionItem[];
  status: MeetingStatus;
  cancelledAt: string | null;
  cancelReason: string | null;
  postedToChannel: boolean;
  createdAt: string;
  updatedAt: string;
  recurrence: MeetingRecurrence | null;
  /** Series templates: occurrence day to the stored meeting that replaces it. */
  exceptions: Record<string, string>;
  seriesId: string | null;
  occurrenceDate: string | null;
}

/** The mock's clock. Real time by default (pages use the real clock); tests pin it. */
export let clock: () => number = () => Date.now();

/** Pins the mock's "now" for tests. Pass null to go back to the real clock. */
export function setMockMeetingsClock(now: Instant | null): void {
  clock = now === null ? () => Date.now() : () => ms(now);
}

/** Dhaka wall-clock time on a day relative to FIXTURE_NOW's day: at(1, "09:30") is Thu 19 Nov 09:30. */
export function at(dayOffset: number, time: string): string {
  const [y, m, d] = dhakaDayKey(FIXTURE_NOW).split("-").map(Number) as [number, number, number];
  const [hh, mm] = time.split(":").map(Number) as [number, number];
  return dhakaToUtc(y, m, d + dayOffset, hh, mm).toISOString();
}

/** Invitees by short id. `came` and `absent` record attendance. */
export function inv(ids: string, attendance: { came?: string; absent?: string } = {}): StoredInvitee[] {
  const came = new Set(attendance.came?.split(" "));
  const absent = new Set(attendance.absent?.split(" "));
  return ids.split(" ").map((id) => ({ personId: `usr_${id}`, attended: came.has(id) ? true : absent.has(id) ? false : null }));
}

export function item(text: string, assignee: string | null, dueDate: string | null, createdBy: string, done = false): StoredActionItem {
  return {
    id: newId("mai"),
    text,
    assigneeId: assignee ? `usr_${assignee}` : null,
    dueDate,
    done,
    doneAt: done ? hoursFromNow(-20) : null,
    createdById: `usr_${createdBy}`,
    createdAt: hoursFromNow(-100),
    deletedAt: null,
    cardId: null,
  };
}

export interface Seed {
  id: string;
  title: string;
  day: number;
  from: string;
  to: string;
  kind: MeetingKind;
  where: string;
  project?: ProjectSeed["id"];
  entity?: EntityId | null;
  organizer: string;
  invitees: StoredInvitee[];
  agenda?: string;
  notes?: string;
  notesBy?: string;
  items?: StoredActionItem[];
  cancelled?: { reason: string; hoursAgo: number };
  posted?: boolean;
  repeat?: MeetingRecurrence;
}

export const MEET = (code: string) => `https://meet.google.com/${code}`;
export const weekly = (interval = 1, until: string | null = null, count: number | null = null): MeetingRecurrence => ({ frequency: "weekly", interval, until, count });

export function seeds(): Seed[] {
  return [
    {
      id: "mtg_scr_review_1112", title: "Scriptor sprint review", day: -6, from: "15:00", to: "16:00", kind: "online", where: MEET("scr-rvw-kqx"),
      project: "prj_scriptor", organizer: "farhan",
      invitees: inv("misbah imran karim rafi tanvir", { came: "misbah imran rafi tanvir", absent: "karim" }),
      agenda: "Demo the sprint's work.\nDecide what ships on 19 Nov.\nPick the next sprint's goal.",
      notes: "Demoed export to PDF and the new editor toolbar.\nPDF export works for letters; tables still break across pages.\nAgreed to ship the editor toolbar on 19 Nov.\nNext sprint goal: comments on documents.",
      items: [
        item("Fix table page breaks in PDF export", "misbah", "2026-11-20", "farhan"),
        item("Write release notes for the editor toolbar", "imran", "2026-11-17", "farhan", true),
        item("Share sprint numbers with Tanvir", "farhan", "2026-11-13", "farhan", true),
      ],
    },
    {
      id: "mtg_monsoon_calibration", title: "Sensor calibration workshop", day: -8, from: "10:00", to: "12:00", kind: "in-person", where: "Lab, bench room",
      project: "prj_monsoon", organizer: "ayesha", invitees: inv("nadia tahmina rafi", { came: "nadia tahmina", absent: "rafi" }),
      agenda: "Calibrate the humidity probes against the reference unit.",
      notes: "Probes 1 to 6 calibrated. Probe 7 drifts by 4% and needs replacing.",
      items: [item("Order two spare humidity probes", "nadia", "2026-11-16", "ayesha")],
    },
    {
      id: "mtg_web_handover", title: "Website refresh handover", day: -3, from: "12:00", to: "12:30", kind: "in-person", where: "Company meeting room",
      project: "prj_website", organizer: "karim", invitees: inv("imran"),
      agenda: "Hand over the site's source and hosting notes.",
      cancelled: { reason: "The project is archived. The handover notes are in its files.", hoursAgo: 96 },
    },
    {
      id: "mtg_monsoon_debrief", title: "Field test debrief", day: -3, from: "11:00", to: "12:00", kind: "in-person", where: "Lab meeting room",
      project: "prj_monsoon", organizer: "ayesha", invitees: inv("nadia tahmina rafi", { came: "nadia tahmina rafi" }),
      agenda: "What worked in the Sylhet field test.\nWhat broke.\nPlan for the second test.",
      notes: "Three of five stations reported for the full week.\nStation 4 lost power on day 3; the battery pack is undersized.\nRain gauge data has gaps on 9 and 10 Nov.",
      items: [
        item("Replace the battery pack at station 4", "tahmina", "2026-11-19", "ayesha"),
        item("Clean the rain gauge data for 1 to 14 Nov", "nadia", "2026-11-22", "ayesha"),
      ],
    },
    {
      id: "mtg_ledger_design", title: "Ledger Mobile design review", day: -2, from: "14:00", to: "15:00", kind: "online", where: MEET("ldg-dsn-wpe"),
      project: "prj_ledger", organizer: "rafi", invitees: inv("misbah karim", { came: "misbah karim" }),
      agenda: "Review the new transaction list and the budget screen.",
      notes: "Transaction list approved with tighter spacing.\nBudget screen needs a clearer over-budget state.",
      items: [
        item("Update the transaction list to the new spacing", "karim", "2026-11-24", "rafi"),
        item("Draft the over-budget state", "misbah", "2026-11-25", "rafi"),
      ],
    },
    {
      id: "mtg_nlp_guidelines", title: "Annotation guidelines review", day: -1, from: "10:00", to: "11:00", kind: "in-person", where: "Lab, room 2",
      project: "prj_bangla_nlp", organizer: "tahmina", invitees: inv("nadia ayesha"),
      agenda: "Agree on how to tag code-mixed Bangla and English sentences.",
    },
    {
      id: "mtg_scr_standup_1117", title: "Scriptor stand-up", day: -1, from: "09:30", to: "09:45", kind: "online", where: MEET("scr-std-up"),
      project: "prj_scriptor", organizer: "farhan", invitees: inv("misbah imran karim"),
    },
    {
      id: "mtg_scr_standup_1118", title: "Scriptor stand-up", day: 0, from: "09:30", to: "09:45", kind: "online", where: MEET("scr-std-up"),
      project: "prj_scriptor", organizer: "farhan", invitees: inv("misbah imran karim"),
    },
    {
      id: "mtg_sync", title: "Scriptor weekly sync", day: 0, from: "11:00", to: "12:00", kind: "in-person", where: "Company meeting room",
      project: "prj_scriptor", organizer: "farhan", invitees: inv("misbah imran karim rafi"),
      agenda: "Status of the PDF export fix.\nComments on documents: scope and first cards.\nAny blockers.",
      posted: true, repeat: weekly(),
    },
    {
      id: "mtg_monsoon_call", title: "Monsoon sensors weekly call", day: -7, from: "15:00", to: "16:00", kind: "online", where: MEET("mns-wkl-cll"),
      project: "prj_monsoon", organizer: "ayesha", invitees: inv("nadia rafi"),
      agenda: "Sensor data from this week.\nPlan for the second field test.",
      repeat: weekly(1, null, 8),
    },
    {
      id: "mtg_ledger_checkin", title: "Ledger Mobile check-in", day: -14, from: "16:00", to: "16:30", kind: "online", where: MEET("ldg-chk-inn"),
      project: "prj_ledger", organizer: "rafi", invitees: inv("misbah karim"), repeat: weekly(1, "2026-12-23"),
    },
    {
      id: "mtg_scr_standup_1119", title: "Scriptor stand-up", day: 1, from: "09:30", to: "09:45", kind: "online", where: MEET("scr-std-up"),
      project: "prj_scriptor", organizer: "farhan", invitees: inv("misbah imran karim"),
    },
    {
      id: "mtg_nlp_planning", title: "Bangla NLP corpus planning", day: 1, from: "11:00", to: "12:30", kind: "in-person", where: "Lab, room 2",
      project: "prj_bangla_nlp", organizer: "tahmina", invitees: inv("nadia ayesha"),
      agenda: "Which sources to add next.\nHow many sentences per annotator per week.",
    },
    {
      id: "mtg_lab_sync", title: "Lab research sync", day: -10, from: "10:00", to: "11:00", kind: "online", where: MEET("lab-rsc-snc"),
      entity: "lab", organizer: "rafi", invitees: inv("ayesha tahmina nadia monir"),
      agenda: "Short updates from each project.\nShared equipment bookings.",
      repeat: weekly(2),
    },
    {
      id: "mtg_monsoon_site", title: "Site visit planning", day: 4, from: "14:00", to: "15:00", kind: "in-person", where: "Lab meeting room",
      project: "prj_monsoon", organizer: "ayesha", invitees: inv("nadia tahmina"),
      cancelled: { reason: "Moved into the weekly call on Wed 18 Nov.", hoursAgo: 20 },
    },
    {
      id: "mtg_ledger_planning", title: "Ledger Mobile sprint planning", day: 4, from: "15:00", to: "16:00", kind: "online", where: MEET("ldg-spr-pln"),
      project: "prj_ledger", organizer: "rafi", invitees: inv("misbah karim"),
      agenda: "Pick the cards for the next two weeks.",
    },
    {
      id: "mtg_townhall", title: "Company town hall", day: 5, from: "11:00", to: "12:00", kind: "in-person", where: "Main office, ground floor hall",
      entity: null, organizer: "tanvir", invitees: inv("monir farhan rafi sadia ayesha tahmina nadia misbah imran karim"),
      agenda: "Welcome from Dr Monir Uddin.\nQuarter in numbers for Company and Lab.\nBig-Matrix Ops roll-out and what changes for you.\nQuestions.",
      repeat: { frequency: "monthly", interval: 1, until: null, count: 6 },
    },
    {
      id: "mtg_scr_review_1124", title: "Scriptor sprint review", day: 6, from: "15:00", to: "16:00", kind: "online", where: MEET("scr-rvw-kqx"),
      project: "prj_scriptor", organizer: "farhan", invitees: inv("misbah imran karim rafi tanvir"),
      agenda: "Demo comments on documents.\nDecide what ships before the town hall follow-up.",
    },
    {
      id: "mtg_review", title: "Lab quarterly review", day: 8, from: "15:00", to: "16:30", kind: "in-person", where: "Lab meeting room",
      entity: "lab", organizer: "rafi", invitees: inv("monir tanvir ayesha tahmina nadia farhan misbah"),
      agenda: "Results from Monsoon Sensors and Bangla NLP Corpus.\nTools the Company team built for the Lab.\nBudget for next quarter.",
    },
  ];
}

export function fromSeed(seed: Seed): StoredMeeting {
  const project = seed.project ? projectSeeds.find((p) => p.id === seed.project) : undefined;
  const created = hoursFromNow(-400);
  return {
    id: seed.id,
    title: seed.title,
    start: at(seed.day, seed.from),
    end: at(seed.day, seed.to),
    kind: seed.kind,
    place: seed.kind === "in-person" ? seed.where : null,
    link: seed.kind === "online" ? seed.where : null,
    projectId: project?.id ?? null,
    entityId: project ? (project.entityId as EntityId) : (seed.entity ?? null),
    organizerId: `usr_${seed.organizer}`,
    invitees: seed.invitees,
    agenda: seed.agenda ?? "",
    notes: {
      text: seed.notes ?? "",
      updatedAt: seed.notes ? at(seed.day, seed.to) : null,
      updatedById: seed.notes ? `usr_${seed.notesBy ?? seed.organizer}` : null,
    },
    actionItems: seed.items ?? [],
    status: seed.cancelled ? "cancelled" : "scheduled",
    cancelledAt: seed.cancelled ? hoursFromNow(-seed.cancelled.hoursAgo) : null,
    cancelReason: seed.cancelled?.reason ?? null,
    postedToChannel: seed.posted ?? false,
    createdAt: created,
    updatedAt: seed.cancelled ? hoursFromNow(-seed.cancelled.hoursAgo) : created,
    recurrence: seed.repeat ?? null,
    exceptions: {},
    seriesId: null,
    occurrenceDate: null,
  };
}

export let store: StoredMeeting[] | null = null;

export function all(): StoredMeeting[] {
  if (!store) {
    store = seeds().map(fromSeed);
    // Last week's Monsoon call has notes, an action item and attendance.
    const call = byId("mtg_monsoon_call");
    if (call) {
      const past = materialize(virtualOccurrence(call, dhakaDayKey(call.start)));
      past.notes = { text: "Station data is complete for 4 of 5 stations.\nSecond field test moves to the first week of December.", updatedAt: past.end, updatedById: "usr_ayesha" };
      past.actionItems = [item("Book transport for the second field test", "rafi", "2026-11-26", "ayesha")];
      past.invitees = past.invitees.map((i) => ({ ...i, attended: true }));
    }
  }
  return store;
}

export function byId(id: string): StoredMeeting | undefined {
  return (store ?? all()).find((m) => m.id === id);
}

/** Restores the seed meetings, for tests. */
export function resetMockMeetings(): void {
  store = null;
}
