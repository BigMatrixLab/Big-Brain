import type {
  EntityId,
  Meeting,
  MeetingActionItem,
  MeetingActionItemInput,
  MeetingActionItemPatch,
  MeetingBusyQuery,
  MeetingConflict,
  MeetingInput,
  MeetingKind,
  MeetingListQuery,
  MeetingNotes,
  MeetingPermissions,
  MeetingPlanningOptions,
  MeetingResponse,
  MeetingStatus,
  MeetingSummary,
  Person,
  PersonRef,
} from "@big-brain/types";
import { dhakaDayKey, dhakaToUtc, dhakaWeekday } from "@big-brain/shared";
import type { Http } from "../http";
import { qs } from "../http";
import { FIXTURE_NOW, hoursFromNow, people, personRef, projectSeeds, type ProjectSeed } from "../mock/fixtures";
import { conflict, hasLevel, invalid, mockList, mockRead, mockWrite, newId, notFound, viewer } from "../mock/transport";
import { ApiError } from "../errors";

/**
 * Meetings (feature plan, Meetings). A project's Leads and Overseer, and
 * Admins and Superadmins, call meetings; Admins and Superadmins may also call
 * one outside any project (a town hall). People see meetings they are invited
 * to, and project members see every meeting of their project.
 */
export interface MeetingsApi {
  /** The signed-in person's meetings, or every meeting of one project with `projectId`. */
  list(query?: MeetingListQuery): Promise<MeetingSummary[]>;
  get(id: string): Promise<Meeting>;
  /** Creates the meeting and notifies the invitees (email and a message from the organiser). */
  create(input: MeetingInput): Promise<Meeting>;
  /** Changes the meeting and notifies the same invitees. */
  update(id: string, input: Partial<MeetingInput>): Promise<Meeting>;
  /** Cancels the meeting and notifies the invitees. It stays on record. */
  cancel(id: string, reason?: string): Promise<Meeting>;
  respond(id: string, response: MeetingResponse): Promise<Meeting>;
  /** Saves the shared notes. Called by the page's auto-save. */
  saveNotes(id: string, text: string): Promise<MeetingNotes>;
  addActionItem(id: string, input: MeetingActionItemInput): Promise<MeetingActionItem>;
  updateActionItem(id: string, itemId: string, patch: MeetingActionItemPatch): Promise<MeetingActionItem>;
  /** Soft-deletes an action item; `restoreActionItem` undoes it. */
  removeActionItem(id: string, itemId: string): Promise<void>;
  restoreActionItem(id: string, itemId: string): Promise<MeetingActionItem>;
  /** Records who came. Invitees not listed are marked absent. */
  setAttendance(id: string, attendedIds: string[]): Promise<Meeting>;
  /** Projects, people and permissions for the "New meeting" form. */
  options(): Promise<MeetingPlanningOptions>;
  /** Invitees who already have a meeting in that time. */
  busy(query: MeetingBusyQuery): Promise<MeetingConflict[]>;
}

// ---------- Pure helpers (exported for tests) ----------

type Instant = string | number | Date;

function ms(input: Instant): number {
  return input instanceof Date ? input.getTime() : typeof input === "number" ? input : Date.parse(input);
}

/** True when [aStart, aEnd) and [bStart, bEnd) share any time. Touching ends do not overlap. */
export function overlaps(aStart: Instant, aEnd: Instant, bStart: Instant, bEnd: Instant): boolean {
  return ms(aStart) < ms(bEnd) && ms(bStart) < ms(aEnd);
}

export interface BusySlot {
  meetingId: string;
  start: string;
  end: string;
  /** People taken up by the slot: the organiser and invitees who did not say no. */
  personIds: string[];
}

/**
 * People in `personIds` who have another slot overlapping [start, end).
 * One entry per person and clashing slot, in time order.
 */
export function findConflicts(
  slots: readonly BusySlot[],
  query: { personIds: readonly string[]; start: Instant; end: Instant; excludeMeetingId?: string },
): Array<{ personId: string; slot: BusySlot }> {
  const wanted = new Set(query.personIds);
  const out: Array<{ personId: string; slot: BusySlot }> = [];
  const sorted = slots.slice().sort((a, b) => ms(a.start) - ms(b.start));
  for (const slot of sorted) {
    if (slot.meetingId === query.excludeMeetingId) continue;
    if (!overlaps(slot.start, slot.end, query.start, query.end)) continue;
    for (const personId of slot.personIds) if (wanted.has(personId)) out.push({ personId, slot });
  }
  return out;
}

/** Start and end of the Dhaka week (Sunday 00:00 to next Sunday 00:00) holding `at`. */
export function dhakaWeekBounds(at: Instant): { start: Date; end: Date } {
  const [y, m, d] = dhakaDayKey(new Date(ms(at))).split("-").map(Number) as [number, number, number];
  const weekday = dhakaWeekday(new Date(ms(at)));
  const start = dhakaToUtc(y, m, d - weekday);
  return { start, end: new Date(start.getTime() + 7 * 86_400_000) };
}

const HTTP_URL = /^https:\/\/[^\s/$.?#].[^\s]*$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// ---------- Mock state ----------

interface StoredInvitee {
  personId: string;
  response: MeetingResponse | null;
  respondedAt: string | null;
  attended: boolean | null;
}

interface StoredActionItem {
  id: string;
  text: string;
  assigneeId: string | null;
  dueDate: string | null;
  done: boolean;
  doneAt: string | null;
  createdById: string;
  createdAt: string;
  deletedAt: string | null;
}

interface StoredMeeting {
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
}

/** The mock's clock. Real time by default (pages use the real clock); tests pin it. */
let clock: () => number = () => Date.now();

/** Pins the mock's "now" for tests. Pass null to go back to the real clock. */
export function setMockMeetingsClock(now: Instant | null): void {
  clock = now === null ? () => Date.now() : () => ms(now);
}

/** Dhaka wall-clock time on a day relative to FIXTURE_NOW's day: at(1, "09:30") is Thu 19 Nov 09:30. */
function at(dayOffset: number, time: string): string {
  const [y, m, d] = dhakaDayKey(FIXTURE_NOW).split("-").map(Number) as [number, number, number];
  const [hh, mm] = time.split(":").map(Number) as [number, number];
  return dhakaToUtc(y, m, d + dayOffset, hh, mm).toISOString();
}

type Answer = MeetingResponse | null | [MeetingResponse | null, boolean];

function inv(answers: Record<string, Answer>, answeredAt = hoursFromNow(-30)): StoredInvitee[] {
  return Object.entries(answers).map(([id, answer]) => {
    const [response, attended] = Array.isArray(answer) ? answer : [answer, null];
    return { personId: `usr_${id}`, response, respondedAt: response ? answeredAt : null, attended };
  });
}

function item(
  text: string,
  assignee: string | null,
  dueDate: string | null,
  createdBy: string,
  done = false,
): StoredActionItem {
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
  };
}

interface Seed {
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
}

const MEET = (code: string) => `https://meet.google.com/${code}`;

function seeds(): Seed[] {
  return [
    {
      id: "mtg_scr_review_1112", title: "Scriptor sprint review", day: -6, from: "15:00", to: "16:00", kind: "online", where: MEET("scr-rvw-kqx"),
      project: "prj_scriptor", organizer: "farhan",
      invitees: inv({ misbah: ["yes", true], imran: ["yes", true], karim: ["maybe", false], rafi: ["yes", true], tanvir: ["yes", true] }),
      agenda: "Demo the sprint's work.\nDecide what ships on 19 Nov.\nPick the next sprint's goal.",
      notes: "Demoed export to PDF and the new editor toolbar.\nPDF export works for letters; tables still break across pages.\nAgreed to ship the editor toolbar on 19 Nov.\nNext sprint goal: comments on documents.",
      notesBy: "farhan",
      items: [
        item("Fix table page breaks in PDF export", "misbah", "2026-11-20", "farhan"),
        item("Write release notes for the editor toolbar", "imran", "2026-11-17", "farhan", true),
        item("Share sprint numbers with Tanvir", "farhan", "2026-11-13", "farhan", true),
      ],
    },
    {
      id: "mtg_monsoon_calibration", title: "Sensor calibration workshop", day: -8, from: "10:00", to: "12:00", kind: "in-person", where: "Lab, bench room",
      project: "prj_monsoon", organizer: "ayesha",
      invitees: inv({ nadia: ["yes", true], tahmina: ["yes", true], rafi: ["no", false] }),
      agenda: "Calibrate the humidity probes against the reference unit.",
      notes: "Probes 1 to 6 calibrated. Probe 7 drifts by 4% and needs replacing.",
      notesBy: "ayesha",
      items: [item("Order two spare humidity probes", "nadia", "2026-11-16", "ayesha")],
    },
    {
      id: "mtg_web_handover", title: "Website refresh handover", day: -3, from: "12:00", to: "12:30", kind: "in-person", where: "Solutions meeting room",
      project: "prj_website", organizer: "karim", invitees: inv({ imran: "yes" }),
      agenda: "Hand over the site's source and hosting notes.",
      cancelled: { reason: "The project is archived. The handover notes are in its files.", hoursAgo: 96 },
    },
    {
      id: "mtg_monsoon_debrief", title: "Field test debrief", day: -3, from: "11:00", to: "12:00", kind: "in-person", where: "Lab meeting room",
      project: "prj_monsoon", organizer: "ayesha",
      invitees: inv({ nadia: ["yes", true], tahmina: ["yes", true], rafi: ["maybe", true] }),
      agenda: "What worked in the Sylhet field test.\nWhat broke.\nPlan for the second test.",
      notes: "Three of five stations reported for the full week.\nStation 4 lost power on day 3; the battery pack is undersized.\nRain gauge data has gaps on 9 and 10 Nov.",
      notesBy: "nadia",
      items: [
        item("Replace the battery pack at station 4", "tahmina", "2026-11-19", "ayesha"),
        item("Clean the rain gauge data for 1 to 14 Nov", "nadia", "2026-11-22", "ayesha"),
      ],
    },
    {
      id: "mtg_ledger_design", title: "Ledger Mobile design review", day: -2, from: "14:00", to: "15:00", kind: "online", where: MEET("ldg-dsn-wpe"),
      project: "prj_ledger", organizer: "rafi", invitees: inv({ misbah: ["yes", true], karim: ["yes", true] }),
      agenda: "Review the new transaction list and the budget screen.",
      notes: "Transaction list approved with tighter spacing.\nBudget screen needs a clearer over-budget state.",
      notesBy: "rafi",
      items: [
        item("Update the transaction list to the new spacing", "karim", "2026-11-24", "rafi"),
        item("Draft the over-budget state", "misbah", "2026-11-25", "rafi"),
      ],
    },
    {
      id: "mtg_nlp_guidelines", title: "Annotation guidelines review", day: -1, from: "10:00", to: "11:00", kind: "in-person", where: "Lab, room 2",
      project: "prj_bangla_nlp", organizer: "tahmina", invitees: inv({ nadia: "yes", ayesha: "maybe" }),
      agenda: "Agree on how to tag code-mixed Bangla and English sentences.",
    },
    {
      id: "mtg_scr_standup_1117", title: "Scriptor stand-up", day: -1, from: "09:30", to: "09:45", kind: "online", where: MEET("scr-std-up"),
      project: "prj_scriptor", organizer: "farhan", invitees: inv({ misbah: "yes", imran: "yes", karim: null }),
    },
    {
      id: "mtg_scr_standup_1118", title: "Scriptor stand-up", day: 0, from: "09:30", to: "09:45", kind: "online", where: MEET("scr-std-up"),
      project: "prj_scriptor", organizer: "farhan", invitees: inv({ misbah: "yes", imran: "yes", karim: null }),
    },
    {
      id: "mtg_sync", title: "Scriptor weekly sync", day: 0, from: "11:00", to: "12:00", kind: "in-person", where: "Solutions meeting room",
      project: "prj_scriptor", organizer: "farhan", invitees: inv({ misbah: "yes", imran: "maybe", karim: null, rafi: "yes" }),
      agenda: "Status of the PDF export fix.\nComments on documents: scope and first cards.\nAny blockers.",
      posted: true,
    },
    {
      id: "mtg_monsoon_call", title: "Monsoon sensors weekly call", day: 0, from: "15:00", to: "16:00", kind: "online", where: MEET("mns-wkl-cll"),
      project: "prj_monsoon", organizer: "ayesha", invitees: inv({ nadia: "yes", rafi: "yes" }),
      agenda: "Sensor data from this week.\nPlan for the second field test.",
    },
    {
      id: "mtg_ledger_checkin", title: "Ledger Mobile check-in", day: 0, from: "16:00", to: "16:30", kind: "online", where: MEET("ldg-chk-inn"),
      project: "prj_ledger", organizer: "rafi", invitees: inv({ misbah: null, karim: "yes" }),
    },
    {
      id: "mtg_scr_standup_1119", title: "Scriptor stand-up", day: 1, from: "09:30", to: "09:45", kind: "online", where: MEET("scr-std-up"),
      project: "prj_scriptor", organizer: "farhan", invitees: inv({ misbah: null, imran: "yes", karim: null }),
    },
    {
      id: "mtg_nlp_planning", title: "Bangla NLP corpus planning", day: 1, from: "11:00", to: "12:30", kind: "in-person", where: "Lab, room 2",
      project: "prj_bangla_nlp", organizer: "tahmina", invitees: inv({ nadia: null, ayesha: "yes" }),
      agenda: "Which sources to add next.\nHow many sentences per annotator per week.",
    },
    {
      id: "mtg_lab_sync", title: "Lab research sync", day: 4, from: "10:00", to: "11:00", kind: "online", where: MEET("lab-rsc-snc"),
      entity: "lab", organizer: "rafi", invitees: inv({ ayesha: "yes", tahmina: "yes", nadia: null, monir: "maybe" }),
      agenda: "Short updates from each project.\nShared equipment bookings for December.",
    },
    {
      id: "mtg_monsoon_site", title: "Site visit planning", day: 4, from: "14:00", to: "15:00", kind: "in-person", where: "Lab meeting room",
      project: "prj_monsoon", organizer: "ayesha", invitees: inv({ nadia: "yes", tahmina: "yes" }),
      cancelled: { reason: "Moved into the weekly call on Wed 18 Nov.", hoursAgo: 20 },
    },
    {
      id: "mtg_ledger_planning", title: "Ledger Mobile sprint planning", day: 4, from: "15:00", to: "16:00", kind: "online", where: MEET("ldg-spr-pln"),
      project: "prj_ledger", organizer: "rafi", invitees: inv({ misbah: null, karim: null }),
      agenda: "Pick the cards for the next two weeks.",
    },
    {
      id: "mtg_townhall", title: "Company town hall", day: 5, from: "11:00", to: "12:00", kind: "in-person", where: "Main office, ground floor hall",
      entity: null, organizer: "tanvir",
      invitees: inv({ monir: "yes", farhan: "yes", rafi: "yes", sadia: "yes", ayesha: "maybe", tahmina: null, nadia: null, misbah: null, imran: "no", karim: "yes" }),
      agenda: "Welcome from Dr Monir Uddin.\nQuarter in numbers for Solutions and Lab.\nBig Brain roll-out and what changes for you.\nQuestions.",
    },
    {
      id: "mtg_scr_review_1124", title: "Scriptor sprint review", day: 6, from: "15:00", to: "16:00", kind: "online", where: MEET("scr-rvw-kqx"),
      project: "prj_scriptor", organizer: "farhan", invitees: inv({ misbah: null, imran: null, karim: null, rafi: "yes", tanvir: "maybe" }),
      agenda: "Demo comments on documents.\nDecide what ships before the town hall follow-up.",
    },
    {
      id: "mtg_review", title: "Lab quarterly review", day: 8, from: "15:00", to: "16:30", kind: "in-person", where: "Lab meeting room",
      entity: "lab", organizer: "rafi",
      invitees: inv({ monir: "yes", tanvir: "yes", ayesha: "yes", tahmina: "maybe", nadia: null, farhan: null, misbah: null }),
      agenda: "Results from Monsoon Sensors and Bangla NLP Corpus.\nTools the Solutions team built for the Lab.\nBudget for next quarter.",
    },
  ];
}

function fromSeed(seed: Seed): StoredMeeting {
  const project = seed.project ? projectSeeds.find((p) => p.id === seed.project) : undefined;
  const created = hoursFromNow(-200);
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
  };
}

let store: StoredMeeting[] | null = null;

function all(): StoredMeeting[] {
  if (!store) store = seeds().map(fromSeed);
  return store;
}

/** Restores the seed meetings, for tests. */
export function resetMockMeetings(): void {
  store = null;
}

// ---------- Mock rules ----------

type ProjectRow = (typeof projectSeeds)[number];

function projectOf(id: string | null): ProjectRow | undefined {
  return id ? projectSeeds.find((p) => p.id === id) : undefined;
}

function isArchived(project: ProjectRow): boolean {
  return "archived" in project && project.archived === true;
}

function isMember(project: ProjectRow | undefined, personId: string): boolean {
  return Boolean(project && (project.memberIds as readonly string[]).includes(personId));
}

function personById(id: string): Person | undefined {
  return people.find((p) => p.id === id);
}

function isInvited(m: StoredMeeting, personId: string): boolean {
  return m.organizerId === personId || m.invitees.some((i) => i.personId === personId);
}

function canSee(m: StoredMeeting, who: Person): boolean {
  return hasLevel("admin", who) || isInvited(m, who.id) || isMember(projectOf(m.projectId), who.id);
}

/** Organiser, the project's Lead, Admins and Superadmins (docs/07-api, Meetings). */
function canManage(m: StoredMeeting, who: Person): boolean {
  return m.organizerId === who.id || projectOf(m.projectId)?.leadId === who.id || hasLevel("admin", who);
}

/** Leads call meetings for their projects; Admins and Superadmins for any project. */
function canCreateFor(project: ProjectRow, who: Person): boolean {
  if (isArchived(project)) return false;
  return project.leadId === who.id || hasLevel("admin", who);
}

function permissionsFor(m: StoredMeeting, who: Person): MeetingPermissions {
  const now = clock();
  const live = m.status === "scheduled";
  const invited = isInvited(m, who.id);
  const manage = canManage(m, who);
  return {
    canEdit: live && manage && ms(m.end) > now,
    canCancel: live && manage && ms(m.end) > now,
    canRespond: live && invited && m.organizerId !== who.id && ms(m.end) > now,
    canEditNotes: live && invited,
    canManageActionItems: live && invited,
    canRecordAttendance: live && manage && ms(m.start) <= now,
  };
}

function ref(id: string): PersonRef {
  return personRef(id);
}

function toSummary(m: StoredMeeting, who: Person): MeetingSummary {
  const project = projectOf(m.projectId);
  const mine = m.invitees.find((i) => i.personId === who.id);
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
    invitees: m.invitees.map((i) => ({ person: ref(i.personId), response: i.response, respondedAt: i.respondedAt, attended: i.attended })),
    status: m.status,
    cancelledAt: m.cancelledAt,
    cancelReason: m.cancelReason,
    isInvited: isInvited(m, who.id),
    isOrganizer: m.organizerId === who.id,
    myResponse: mine?.response ?? null,
    hasNotes: m.notes.text.trim().length > 0,
    openActionItems: m.actionItems.filter((a) => !a.deletedAt && !a.done).length,
  };
}

function toActionItem(a: StoredActionItem): MeetingActionItem {
  return {
    id: a.id,
    text: a.text,
    assignee: a.assigneeId ? ref(a.assigneeId) : null,
    dueDate: a.dueDate,
    done: a.done,
    doneAt: a.doneAt,
    createdBy: ref(a.createdById),
    createdAt: a.createdAt,
  };
}

function toMeeting(m: StoredMeeting, who: Person): Meeting {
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

function forbidden(message: string): never {
  throw new ApiError("forbidden", message, 403);
}

/** A meeting the viewer may see, or the API's not-found / forbidden error. */
function visible(id: string): StoredMeeting {
  const m = all().find((x) => x.id === id) ?? notFound("That meeting");
  if (!canSee(m, viewer())) forbidden("This meeting is only open to its invitees and project members.");
  return m;
}

function sortByStart(list: StoredMeeting[], direction: 1 | -1 = 1): StoredMeeting[] {
  return list.slice().sort((a, b) => direction * (ms(a.start) - ms(b.start)) || a.title.localeCompare(b.title));
}

function listFor(query: MeetingListQuery): StoredMeeting[] {
  const who = viewer();
  let rows: StoredMeeting[];
  if (query.projectId) {
    const project = projectOf(query.projectId) ?? notFound("That project");
    if (!isMember(project, who.id) && !hasLevel("admin", who)) forbidden("Only the project's members can see its meetings.");
    rows = all().filter((m) => m.projectId === project.id);
  } else {
    rows = all().filter((m) => isInvited(m, who.id));
  }

  if (query.entity && query.entity !== "all" && hasLevel("admin", who)) {
    rows = rows.filter((m) => m.entityId === null || m.entityId === query.entity);
  }

  const now = clock();
  if (query.from || query.to) {
    const from = query.from ? ms(query.from) : -Infinity;
    const to = query.to ? ms(query.to) : Infinity;
    return sortByStart(rows.filter((m) => ms(m.end) > from && ms(m.start) < to));
  }
  switch (query.range ?? "upcoming") {
    case "past":
      return sortByStart(rows.filter((m) => ms(m.end) <= now), -1);
    case "week": {
      const week = dhakaWeekBounds(now);
      return sortByStart(rows.filter((m) => overlaps(m.start, m.end, week.start, week.end)));
    }
    default:
      return sortByStart(rows.filter((m) => ms(m.end) > now));
  }
}

function slotsOf(rows: StoredMeeting[]): BusySlot[] {
  return rows
    .filter((m) => m.status === "scheduled")
    .map((m) => ({
      meetingId: m.id,
      start: m.start,
      end: m.end,
      personIds: [m.organizerId, ...m.invitees.filter((i) => i.response !== "no").map((i) => i.personId)],
    }));
}

function planningOptions(who: Person, withLists: boolean): MeetingPlanningOptions {
  const projects = projectSeeds
    .filter((p) => !isArchived(p) && (isMember(p, who.id) || hasLevel("admin", who)))
    .map((p) => ({
      id: p.id,
      name: p.name,
      entityId: p.entityId as EntityId,
      memberIds: [...p.memberIds],
      canCreate: canCreateFor(p, who),
    }));
  const canCreateWithoutProject = hasLevel("admin", who);
  return {
    canCreate: canCreateWithoutProject || projects.some((p) => p.canCreate),
    canCreateWithoutProject,
    projects: withLists ? projects : [],
    people: withLists ? people.filter((p) => p.status === "active").map((p) => ref(p.id)) : [],
  };
}

// ---------- Validation ----------

interface CleanInput {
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
}

function validateInput(input: MeetingInput, who: Person, existing?: StoredMeeting): CleanInput {
  const fields: Record<string, string> = {};
  const title = (input.title ?? "").trim();
  if (!title) fields.title = "Enter a title, for example \"Scriptor weekly sync\".";
  else if (title.length > 120) fields.title = "Keep the title under 120 characters.";

  const start = ms(input.start);
  const end = ms(input.end);
  if (Number.isNaN(start)) fields.start = "Choose a date and start time.";
  else if (Number.isNaN(end) || end <= start) fields.end = "Choose an end time after the start time.";
  else if (end - start > 12 * 3_600_000) fields.end = "Keep a meeting under 12 hours.";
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
  };
}

function editable(id: string): StoredMeeting {
  const m = visible(id);
  const who = viewer();
  if (!canManage(m, who)) forbidden("Only the organiser, the project's Leads and Admins can change this meeting.");
  if (m.status === "cancelled") conflict("This meeting was cancelled. Create a new one instead.");
  if (ms(m.end) <= clock()) conflict("This meeting has ended and can no longer be changed.");
  return m;
}

function actionItemsOpen(id: string): StoredMeeting {
  const m = visible(id);
  if (!permissionsFor(m, viewer()).canManageActionItems) forbidden("Only invitees can change this meeting's action items.");
  return m;
}

function findItem(m: StoredMeeting, itemId: string): StoredActionItem {
  return m.actionItems.find((a) => a.id === itemId) ?? notFound("That action item");
}

function checkAssignee(m: StoredMeeting, assigneeId: string | null | undefined): void {
  if (assigneeId && !isInvited(m, assigneeId)) invalid("Assign it to someone invited to the meeting.", { fields: { assigneeId: "Choose an invitee." } });
}

function checkDueDate(dueDate: string | null | undefined): void {
  if (dueDate && !DAY.test(dueDate)) invalid("Choose a due date.", { fields: { dueDate: "Choose a due date." } });
}

// ---------- Mock ----------

export function mockMeetingsApi(): MeetingsApi {
  return {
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
        const meeting: StoredMeeting = {
          id: newId("mtg"),
          title: clean.title,
          start: clean.start,
          end: clean.end,
          kind: clean.kind,
          place: clean.place,
          link: clean.link,
          projectId: clean.project?.id ?? null,
          entityId: clean.entityId,
          organizerId: who.id,
          invitees: clean.inviteeIds.map((personId) => ({ personId, response: null, respondedAt: null, attended: null })),
          agenda: clean.agenda,
          notes: { text: "", updatedAt: null, updatedById: null },
          actionItems: [],
          status: "scheduled",
          cancelledAt: null,
          cancelReason: null,
          postedToChannel: clean.postToChannel,
          createdAt: now,
          updatedAt: now,
        };
        all().push(meeting);
        return toMeeting(meeting, who);
      }),

    update: (id, patch) =>
      mockWrite(() => {
        const who = viewer();
        const m = editable(id);
        const merged: MeetingInput = {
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
        };
        const clean = validateInput(merged, who, m);
        const timeChanged = clean.start !== m.start || clean.end !== m.end;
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
        // A new time asks everyone again; otherwise answers are kept.
        m.invitees = clean.inviteeIds.map((personId) => {
          const before = kept.get(personId);
          return before && !timeChanged ? before : { personId, response: null, respondedAt: null, attended: null };
        });
        m.updatedAt = new Date(clock()).toISOString();
        return toMeeting(m, who);
      }),

    cancel: (id, reason) =>
      mockWrite(() => {
        const who = viewer();
        const m = visible(id);
        if (!canManage(m, who)) forbidden("Only the organiser, the project's Leads and Admins can cancel this meeting.");
        if (m.status === "cancelled") conflict("This meeting is already cancelled.");
        if (ms(m.end) <= clock()) conflict("This meeting has ended and can no longer be cancelled.");
        const text = (reason ?? "").trim();
        if (text.length > 500) invalid("Keep the reason under 500 characters.", { fields: { reason: "Keep it under 500 characters." } });
        const now = new Date(clock()).toISOString();
        m.status = "cancelled";
        m.cancelledAt = now;
        m.cancelReason = text || null;
        m.updatedAt = now;
        return toMeeting(m, who);
      }),

    respond: (id, response) =>
      mockWrite(() => {
        const who = viewer();
        const m = visible(id);
        const mine = m.invitees.find((i) => i.personId === who.id);
        if (!mine) forbidden(m.organizerId === who.id ? "You organise this meeting." : "Only invitees can answer.");
        if (m.status === "cancelled") conflict("This meeting was cancelled.");
        if (ms(m.end) <= clock()) conflict("This meeting has ended.");
        if (response !== "yes" && response !== "no" && response !== "maybe") invalid("Answer yes, no or maybe.");
        mine.response = response;
        mine.respondedAt = new Date(clock()).toISOString();
        return toMeeting(m, who);
      }),

    saveNotes: (id, text) =>
      mockWrite(() => {
        const who = viewer();
        const m = visible(id);
        if (!permissionsFor(m, who).canEditNotes) forbidden("Only invitees can edit the notes.");
        if (text.length > 20_000) invalid("Keep the notes under 20,000 characters.", { fields: { notes: "Shorten the notes." } });
        m.notes = { text, updatedAt: new Date(clock()).toISOString(), updatedById: who.id };
        return { text, updatedAt: m.notes.updatedAt, updatedBy: ref(who.id) };
      }),

    addActionItem: (id, input) =>
      mockWrite(() => {
        const who = viewer();
        const m = actionItemsOpen(id);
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
        };
        m.actionItems.push(row);
        return toActionItem(row);
      }),

    updateActionItem: (id, itemId, patch) =>
      mockWrite(() => {
        const m = actionItemsOpen(id);
        const row = findItem(m, itemId);
        if (row.deletedAt) notFound("That action item");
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
        const row = findItem(actionItemsOpen(id), itemId);
        row.deletedAt = new Date(clock()).toISOString();
      }),

    restoreActionItem: (id, itemId) =>
      mockWrite(() => {
        const row = findItem(actionItemsOpen(id), itemId);
        row.deletedAt = null;
        return toActionItem(row);
      }),

    setAttendance: (id, attendedIds) =>
      mockWrite(() => {
        const who = viewer();
        const m = visible(id);
        if (!permissionsFor(m, who).canRecordAttendance) {
          if (!canManage(m, who)) forbidden("Only the organiser can record attendance.");
          conflict("Attendance can be recorded once the meeting has started.");
        }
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
          const byId = new Map(all().map((m) => [m.id, m]));
          return findConflicts(slotsOf(all()), query).map(({ personId, slot }) => {
            const other = byId.get(slot.meetingId);
            return {
              person: ref(personId),
              start: slot.start,
              end: slot.end,
              title: other && canSee(other, who) ? other.title : null,
            };
          });
        },
        () => [],
      ),
  };
}

// ---------- HTTP ----------

const path = (id: string) => `/v1/meetings/${encodeURIComponent(id)}`;

export function httpMeetingsApi(http: Http): MeetingsApi {
  return {
    list: ({ projectId, ...query } = {}) => {
      const search = qs({ range: query.range, from: query.from, to: query.to, entity: query.entity });
      return http.get(projectId ? `/v1/projects/${encodeURIComponent(projectId)}/meetings${search}` : `/v1/me/meetings${search}`);
    },
    get: (id) => http.get(path(id)),
    create: (input) =>
      http.post(input.projectId ? `/v1/projects/${encodeURIComponent(input.projectId)}/meetings` : "/v1/meetings", input),
    update: (id, input) => http.patch(path(id), input),
    cancel: (id, reason) => http.post(`${path(id)}/cancel`, { reason }),
    respond: (id, response) => http.put(`${path(id)}/response`, { response }),
    saveNotes: (id, text) => http.put(`${path(id)}/notes`, { text }),
    addActionItem: (id, input) => http.post(`${path(id)}/action-items`, input),
    updateActionItem: (id, itemId, patch) => http.patch(`${path(id)}/action-items/${encodeURIComponent(itemId)}`, patch),
    removeActionItem: (id, itemId) => http.delete(`${path(id)}/action-items/${encodeURIComponent(itemId)}`),
    restoreActionItem: (id, itemId) => http.post(`${path(id)}/action-items/${encodeURIComponent(itemId)}/restore`),
    setAttendance: (id, attendedIds) => http.put(`${path(id)}/attendance`, { attendedIds }),
    options: () => http.get("/v1/me/meetings/options"),
    busy: (query) => http.post("/v1/meetings/busy", query),
  };
}
