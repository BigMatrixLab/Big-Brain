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
  MeetingRecurrence,
  MeetingScope,
  MeetingStatus,
  MeetingSummary,
  Person,
  PersonMeetings,
  PersonRef,
} from "@big-brain/types";
import { dhakaDayKey, dhakaToUtc, dhakaWeekday } from "@big-brain/shared";
import type { Http } from "../http";
import { qs } from "../http";
import { FIXTURE_NOW, hoursFromNow, people, personRef, projectSeeds, type ProjectSeed } from "../mock/fixtures";
import { conflict, hasLevel, invalid, mockList, mockRead, mockWrite, newId, notFound, viewer } from "../mock/transport";
import { ApiError } from "../errors";
import { httpMeetingCards, mockMeetingCards, type MeetingCardsApi } from "./meetings-cards";
import { mockCanMakeCards, mockCardRef } from "./projects";

/**
 * Meetings (feature plan, Meetings). A project's Leads and Overseer, and
 * Admins and Superadmins, call meetings; Admins and Superadmins may also call
 * one outside any project (a town hall). People see meetings they are invited
 * to, and project members see every meeting of their project. There is no
 * RSVP: invitees are told, and the organiser records attendance afterwards.
 * Meetings may repeat; each occurrence has its own notes and action items.
 */
export interface MeetingsApi extends MeetingCardsApi {
  /** The signed-in person's meetings, or every meeting of one project with `projectId`. */
  list(query?: MeetingListQuery): Promise<MeetingSummary[]>;
  /** A meeting or occurrence. A series id opens its next occurrence. */
  get(id: string): Promise<Meeting>;
  /** Creates the meeting (or series) and notifies the invitees (email and a message from the organiser). */
  create(input: MeetingInput): Promise<Meeting>;
  /** Changes the meeting, or with scope "following" this and later occurrences, and notifies the invitees. */
  update(id: string, input: Partial<MeetingInput>, scope?: MeetingScope): Promise<Meeting>;
  /** Cancels the meeting (or this and later occurrences) and notifies the invitees. It stays on record. */
  cancel(id: string, reason?: string, scope?: MeetingScope): Promise<Meeting>;
  /** Saves the notes. Organiser, project Lead and Admins write them; invitees read them. */
  saveNotes(id: string, text: string): Promise<MeetingNotes>;
  addActionItem(id: string, input: MeetingActionItemInput): Promise<MeetingActionItem>;
  /** Editors change anything; the assignee may only check their own item on or off. */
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

const HOUR = 3_600_000;
const DAY_MS = 24 * HOUR;
const DHAKA_OFFSET = 6 * HOUR;
/** How far repeating meetings are expanded either side of now. */
export const EXPAND_WEEKS = 8;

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
  /** People taken up by the slot: the organiser and invitees. */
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
  return { start, end: new Date(start.getTime() + 7 * DAY_MS) };
}

/** "2026-11-30" plus `days` (negative goes back). */
export function addDays(dayKey: string, days: number): string {
  const [y, m, d] = dayKey.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export interface Occurrence {
  /** Dhaka day, "YYYY-MM-DD": the occurrence's key within its series. */
  date: string;
  start: string;
  end: string;
  /** 0 for the first occurrence. */
  index: number;
}

/** Problems with a rule, phrased as how to fix them. */
export function recurrenceProblem(rule: MeetingRecurrence, firstDay: string): string | undefined {
  if (!["daily", "weekly", "monthly"].includes(rule.frequency)) return "Choose how often it repeats.";
  if (!Number.isInteger(rule.interval) || rule.interval < 1 || rule.interval > 52) return "Repeat every 1 to 52 days, weeks or months.";
  if (rule.count !== null && (!Number.isInteger(rule.count) || rule.count < 2 || rule.count > 200)) return "Repeat 2 to 200 times.";
  if (rule.until !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(rule.until) || rule.until <= firstDay)) return "Choose an end date after the first meeting.";
  if (rule.until !== null && rule.count !== null) return "End the series on a date or after a number of meetings, not both.";
  return undefined;
}

/**
 * Occurrences of a repeating meeting that overlap [from, to), in order. Each
 * keeps the first meeting's Dhaka wall-clock time and length. Monthly rules
 * on the 29th to 31st fall on the last day of shorter months, and the next
 * month goes back to the original day.
 */
export function expandOccurrences(
  rule: MeetingRecurrence,
  first: { start: Instant; end: Instant },
  window: { from: Instant; to: Instant },
): Occurrence[] {
  const startMs = ms(first.start);
  const length = ms(first.end) - startMs;
  const local = new Date(startMs + DHAKA_OFFSET);
  const [y, m, d] = [local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate()];
  const [hh, mm] = [local.getUTCHours(), local.getUTCMinutes()];
  const from = ms(window.from);
  const to = ms(window.to);
  const out: Occurrence[] = [];

  for (let index = 0; index < 5000; index += 1) {
    if (rule.count !== null && index >= rule.count) break;
    const step = index * rule.interval;
    let start: Date;
    if (rule.frequency === "monthly") {
      const months = m - 1 + step;
      const year = y + Math.floor(months / 12);
      const month = (months % 12) + 1;
      start = dhakaToUtc(year, month, Math.min(d, daysInMonth(year, month)), hh, mm);
    } else {
      start = dhakaToUtc(y, m, d + step * (rule.frequency === "weekly" ? 7 : 1), hh, mm);
    }
    const date = dhakaDayKey(start);
    if (rule.until !== null && date > rule.until) break;
    if (start.getTime() >= to) break;
    if (start.getTime() + length > from) {
      out.push({ date, start: start.toISOString(), end: new Date(start.getTime() + length).toISOString(), index });
    }
  }
  return out;
}

/** The occurrence on a Dhaka day, if the rule has one. */
export function occurrenceOn(rule: MeetingRecurrence, first: { start: Instant; end: Instant }, date: string): Occurrence | null {
  const from = dhakaToUtc(...(date.split("-").map(Number) as [number, number, number]));
  return expandOccurrences(rule, first, { from, to: new Date(from.getTime() + DAY_MS) }).find((o) => o.date === date) ?? null;
}

const HTTP_URL = /^https:\/\/[^\s/$.?#].[^\s]*$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const OCCURRENCE_ID = /^(.+)__(\d{4}-\d{2}-\d{2})$/;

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

/** Invitees by short id. `came` and `absent` record attendance. */
function inv(ids: string, attendance: { came?: string; absent?: string } = {}): StoredInvitee[] {
  const came = new Set(attendance.came?.split(" "));
  const absent = new Set(attendance.absent?.split(" "));
  return ids.split(" ").map((id) => ({ personId: `usr_${id}`, attended: came.has(id) ? true : absent.has(id) ? false : null }));
}

function item(text: string, assignee: string | null, dueDate: string | null, createdBy: string, done = false): StoredActionItem {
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
  repeat?: MeetingRecurrence;
}

const MEET = (code: string) => `https://meet.google.com/${code}`;
const weekly = (interval = 1, until: string | null = null, count: number | null = null): MeetingRecurrence => ({ frequency: "weekly", interval, until, count });

function seeds(): Seed[] {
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

function fromSeed(seed: Seed): StoredMeeting {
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

let store: StoredMeeting[] | null = null;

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

function byId(id: string): StoredMeeting | undefined {
  return (store ?? all()).find((m) => m.id === id);
}

/** Restores the seed meetings, for tests. */
export function resetMockMeetings(): void {
  store = null;
}

// ---------- Series ----------

function virtualOccurrence(series: StoredMeeting, date: string): StoredMeeting {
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
function materialize(m: StoredMeeting): StoredMeeting {
  if (byId(m.id)) return byId(m.id) as StoredMeeting;
  const series = m.seriesId ? byId(m.seriesId) : undefined;
  if (series && m.occurrenceDate) series.exceptions[m.occurrenceDate] = m.id;
  all().push(m);
  return m;
}

/** Every listable meeting overlapping [from, to): singles, stored occurrences and expanded ones. */
function instances(from: number, to: number): StoredMeeting[] {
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
function resolve(id: string): StoredMeeting {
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

function ref(id: string): PersonRef {
  return personRef(id);
}

function toSummary(m: StoredMeeting, who: Person): MeetingSummary {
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
    card: ((c) => (c ? { id: c.id, reference: c.ref, projectId: c.projectId } : null))(a.cardId ? mockCardRef(a.cardId) : null),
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

/** A meeting the viewer may see (possibly a virtual occurrence), or the API's not-found / forbidden error. */
function visible(id: string): StoredMeeting {
  const m = resolve(id);
  if (!canSee(m, viewer())) forbidden("This meeting is only open to its invitees and project members.");
  return m;
}

function sortByStart(list: StoredMeeting[], direction: 1 | -1 = 1): StoredMeeting[] {
  return list.slice().sort((a, b) => direction * (ms(a.start) - ms(b.start)) || a.title.localeCompare(b.title));
}

function listFor(query: MeetingListQuery): StoredMeeting[] {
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

function planningOptions(who: Person, withLists: boolean): MeetingPlanningOptions {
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
  /** Undefined when the input did not mention it. */
  recurrence: MeetingRecurrence | null | undefined;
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
function apply(m: StoredMeeting, clean: CleanInput, now: string): void {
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
function newRecord(clean: CleanInput, rule: MeetingRecurrence | null, organizerId: string, now: string, id = newId(rule ? "mts" : "mtg")): StoredMeeting {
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
function endSeriesBefore(series: StoredMeeting, date: string): void {
  if (!series.recurrence) return;
  if (date <= dhakaDayKey(series.start)) {
    series.status = "cancelled";
    return;
  }
  series.recurrence = { ...series.recurrence, until: addDays(date, -1), count: null };
}

function editable(id: string): StoredMeeting {
  const m = visible(id);
  if (!canManage(m, viewer())) forbidden("Only the organiser, the project's Leads and Admins can change this meeting.");
  if (m.status === "cancelled") conflict("This meeting was cancelled. Create a new one instead.");
  if (ms(m.end) <= clock()) conflict("This meeting has ended and can no longer be changed.");
  return m;
}

function notesWriter(id: string, what: string): StoredMeeting {
  const m = visible(id);
  if (!permissionsFor(m, viewer()).canEditNotes) forbidden(`Only the organiser, the project's Leads and Admins can change ${what}.`);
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

function mergeInput(patch: Partial<MeetingInput>, m: StoredMeeting): MeetingInput {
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

function updateMeeting(id: string, patch: Partial<MeetingInput>, scope: MeetingScope): Meeting {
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

function cancelMeeting(id: string, reason: string | undefined, scope: MeetingScope): Meeting {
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

// ---------- Mock ----------

export function mockMeetingsApi(): MeetingsApi {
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

// ---------- HTTP ----------

const path = (id: string) => `/v1/meetings/${encodeURIComponent(id)}`;

export function httpMeetingsApi(http: Http): MeetingsApi {
  return {
    ...httpMeetingCards(http),
    list: ({ projectId, ...query } = {}) => {
      const search = qs({ range: query.range, from: query.from, to: query.to, entity: query.entity, show: query.show });
      return http.get(projectId ? `/v1/projects/${encodeURIComponent(projectId)}/meetings${search}` : `/v1/me/meetings${search}`);
    },
    get: (id) => http.get(path(id)),
    create: (input) =>
      http.post(input.projectId ? `/v1/projects/${encodeURIComponent(input.projectId)}/meetings` : "/v1/meetings", input),
    update: (id, input, scope = "this") => http.patch(`${path(id)}${qs({ scope })}`, input),
    cancel: (id, reason, scope = "this") => http.post(`${path(id)}/cancel`, { reason, scope }),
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
