import type {
  EntityId,
  LogBookEntry,
  LogBookGridRow,
  LogBookGridState,
  LogBookHistoryQuery,
  LogBookLine,
  LogBookRemindInput,
  LogBookRemindResult,
  LogBookSaveInput,
  LogBookStatus,
  LogBookSuggestion,
  LogBookTeam,
  LogBookTeamQuery,
  LogBookVersion,
  LogBookWeek,
  LogBookWeekQuery,
  LogBookWeeksQuery,
  LogBookWeekSummary,
  Person,
} from "@big-brain/types";
import {
  dhakaDayKey,
  isFutureLogWeek,
  isLate,
  isLogWeekOver,
  logWeekFor,
  parseLogWeekId,
  recentLogWeeks,
  shiftLogWeek,
  type LogWeek,
  suggestionText,
} from "@big-brain/shared";
import type { Http } from "../http";
import { qs } from "../http";
import { FIXTURE_NOW, people, personRef, projectSeeds } from "../mock/fixtures";
import { conflict, invalid, mockList, mockWrite, newId, notFound, requireLevel, viewer } from "../mock/transport";
import { ApiError } from "../errors";

// The logbook module's API. Add methods to LogBookApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

export interface LogBookApi {
  /**
   * Past weeks the signed-in person has not logged, oldest first. Always empty
   * for people exempt from the Log Book (the CEO). Drives the sign-in modal.
   */
  missingWeeks(): Promise<LogBookWeek[]>;
  /** One week's entry: the signed-in person's, or anyone's for Admins and Superadmins. Defaults to this week. */
  week(query?: LogBookWeekQuery): Promise<LogBookEntry>;
  /** Week summaries, newest first, this week included. Only weeks the person must log. */
  weeks(query: LogBookWeeksQuery): Promise<LogBookWeekSummary[]>;
  /** Auto-save. Before submission it saves the draft; after it, the change is kept as an edit in the history. */
  saveDraft(input: LogBookSaveInput): Promise<LogBookEntry>;
  /** Submits the week once. After Thursday 23:59 Dhaka it is marked Late. */
  submit(input: LogBookSaveInput): Promise<LogBookEntry>;
  /** Every submitted version, oldest first. The writer, Admins and Superadmins. */
  history(query: LogBookHistoryQuery): Promise<LogBookVersion[]>;
  /** People by weeks for the Admin grid. Admin and Superadmin. */
  team(query: LogBookTeamQuery): Promise<LogBookTeam>;
  /** Lines suggested from cards the signed-in person moved to Done that week. */
  importFromCards(input: { weekId: string }): Promise<LogBookSuggestion[]>;
  /** Emails everyone with missing weeks now. Superadmin. The automatic reminder goes out Friday 10:00 Dhaka. */
  remind(input?: LogBookRemindInput): Promise<LogBookRemindResult>;
}

// ---------- Mock: clock ----------

/*
 * The mock's clock starts at FIXTURE_NOW (Wed 18 Nov 2026, 10:30 Dhaka) and
 * runs forward from when the page loaded, so seeded weeks always read the same
 * and "Saved 10:41" stays believable. Tests can fix it.
 */
const LOADED_AT = Date.now();
let fixedNow: string | null = null;

export function mockLogBookNow(): Date {
  if (fixedNow) return new Date(fixedNow);
  return new Date(Date.parse(FIXTURE_NOW) + (Date.now() - LOADED_AT));
}

/** Tests only: pin the mock's clock, or pass null to let it run again. */
export function setMockLogBookNow(iso: string | null): void {
  fixedNow = iso;
}

// ---------- Mock: seed data ----------

/** Who has missing weeks in the fixtures, and how many weeks back. The sign-in modal and notifications use these too. */
const MISSING_WEEKS_BACK: Record<string, number[]> = {
  usr_misbah: [3, 1],
  usr_nadia: [1],
  usr_imran: [2, 1],
  usr_rafi: [1],
};

/** Weeks submitted late, with how many hours after the week's end. */
const LATE_WEEKS_BACK: Record<string, Record<number, number>> = {
  usr_misbah: { 5: 40 },
  usr_nadia: { 4: 62, 7: 20 },
  usr_imran: { 3: 85, 6: 15 },
  // Filled in this week (Mon 16 Nov and Sun 15 Nov): "late this week" on the grid.
  usr_rafi: { 2: 230 },
  usr_sadia: { 3: 400 },
  usr_karim: { 6: 38 },
  usr_ayesha: { 8: 18 },
  usr_tahmina: { 9: 64 },
};

/** Weeks edited after submission: weeks back to number of edits. */
const EDITED_WEEKS_BACK: Record<string, Record<number, number>> = {
  usr_misbah: { 2: 2, 5: 1, 7: 1 },
  usr_nadia: { 2: 1, 4: 1 },
  usr_farhan: { 1: 1, 4: 2 },
  usr_ayesha: { 3: 1 },
  usr_tahmina: { 5: 1 },
  usr_rafi: { 6: 1 },
  usr_karim: { 2: 1 },
  usr_imran: { 4: 1 },
  usr_tanvir: { 3: 1 },
  usr_sadia: { 1: 1 },
};

/** This week (Sun 15 to Thu 19 Nov): who has submitted already, and how many draft lines the others have. */
const THIS_WEEK: Record<string, { submittedHours?: number; draftLines: number }> = {
  // Hours after Sunday 00:00 Dhaka.
  usr_farhan: { submittedHours: 57.2, draftLines: 4 },
  usr_tahmina: { submittedHours: 41.7, draftLines: 3 },
  usr_misbah: { draftLines: 2 },
  usr_nadia: { draftLines: 1 },
  usr_ayesha: { draftLines: 2 },
  usr_rafi: { draftLines: 3 },
  usr_karim: { draftLines: 1 },
  usr_tanvir: { draftLines: 2 },
  usr_imran: { draftLines: 0 },
  usr_sadia: { draftLines: 0 },
};

/** Draft lines saved for a week that then went missing (never submitted). */
const MISSING_DRAFT_LINES: Record<string, Record<number, number>> = {
  usr_misbah: { 1: 1 },
};

/** What each person typically writes. Invented. `{n}` varies by week. */
const LINE_POOLS: Record<string, string[]> = {
  usr_tanvir: [
    "Reviewed the Q4 budget heads with the finance team",
    "Approved {n} expense requests for Company and Lab",
    "Met the Lab leads about the Monsoon Sensors procurement delay",
    "Interviewed two candidates for the research assistant post",
    "Signed the office lease renewal for Banani",
    "Ran the monthly operations review with Rafiul and Sadia",
    "Checked October salaries before they went to the bank",
    "Agreed the Scriptor pilot terms with the university library",
    "Drafted the 2027 hiring plan for both entities",
    "Visited the Gazipur field site with Ayesha",
  ],
  usr_farhan: [
    "Merged the Scriptor export to DOCX branch (SCR-43)",
    "Reviewed Misbah's pull request for the sync queue",
    "Fixed the session refresh bug on slow connections",
    "Planned sprint {n} with Rafiul and the Scriptor team",
    "Set up preview deployments for every Scriptor pull request",
    "Paired with Imran on the end-to-end test setup",
    "Cut the database queries on the board page from 14 to 3",
    "Wrote the decision record for moving search to the Worker",
    "Profiled the editor and removed two slow re-renders",
    "Upgraded the build to the latest TypeScript release",
  ],
  usr_rafi: [
    "Ran the Ledger Mobile sprint review and demo",
    "Updated the Monsoon Sensors timeline after the vendor delay",
    "Wrote acceptance criteria for {n} Scriptor cards",
    "Held one-to-ones with Misbah and Karim",
    "Sent the weekly status report to Tanvir",
    "Groomed the Ledger Mobile backlog for next sprint",
    "Booked the field trip to Sylhet for the sensor team",
    "Agreed the Scriptor pilot schedule with the library",
    "Reviewed risks on the Bangla NLP Corpus budget",
  ],
  usr_sadia: [
    "Processed October attendance for payroll",
    "Renewed the office internet contract",
    "Arranged transport for the Sylhet field trip",
    "Ordered {n} new chairs for the Lab room",
    "Filed the trade licence renewal for Company",
    "Onboarded Ruma: laptop, email and ID card",
    "Updated the leave register for November",
    "Organised the quarterly team lunch",
    "Collected quotes for the generator service",
  ],
  usr_ayesha: [
    "Calibrated the rain gauge sensors at the Gazipur site",
    "Wrote the methods section of the sensor drift paper (MON-10)",
    "Reviewed Nadia's soil sample labels for batch {n}",
    "Cleaned three weeks of humidity readings (MON-9)",
    "Met the vendor about replacement sensor boards",
    "Planned the next field trip with Rafiul",
    "Fitted the drift model to the August data",
    "Read four papers on low-cost rainfall sensors",
    "Presented early results at the Lab seminar",
  ],
  usr_tahmina: [
    "Annotated {n} sentences for the named entity set",
    "Trained the baseline tokenizer on the news corpus (BNC-18)",
    "Wrote annotation guidelines for place names",
    "Checked agreement between two annotators on batch 6 (BNC-17)",
    "Cleaned duplicate articles from the corpus",
    "Met the linguistics department about a data sharing agreement",
    "Ran the first spelling normaliser evaluation",
    "Reviewed Nadia's annotations for consistency",
    "Drafted the corpus datasheet",
  ],
  usr_nadia: [
    "Collected {n} soil samples from the Sylhet tea garden plots",
    "Cleaned and labelled sample batch 3 for the spectrometer",
    "Wrote the field trip expense request with receipts",
    "Annotated 250 sentences for the Bangla NLP Corpus (BNC-17)",
    "Logged sensor readings from the Gazipur site (MON-12)",
    "Backed up the field notebook scans to the shared drive",
    "Prepared reagents for Tuesday's soil tests",
    "Helped Ayesha replace two faulty sensor boards",
    "Checked spelling variants in the news corpus sample",
  ],
  usr_misbah: [
    "Fixed the offline sync conflict in Ledger Mobile",
    "Built the Scriptor citation picker (SCR-31)",
    "Added keyboard support to the citation picker",
    "Wrote unit tests for the sync queue",
    "Reviewed Imran's pull request for the login rate limit",
    "Fixed 2FA code paste on Android (SCR-32)",
    "Moved Ledger Mobile receipts upload to signed URLs",
    "Paired with Karim on the onboarding screens",
    "Closed {n} bugs from the Scriptor pilot feedback",
    "Updated the Ledger Mobile release notes",
  ],
  usr_imran: [
    "Wrote end-to-end tests for Scriptor sign in (SCR-32)",
    "Fixed the login rate limit off-by-one",
    "Set up the test database seeding script",
    "Reviewed Misbah's sync queue tests",
    "Moved the website contact form to the Worker",
    "Fixed {n} flaky tests in the board suite",
    "Documented the local setup for new developers",
    "Added error tracking to Scriptor",
  ],
  usr_karim: [
    "Designed the Ledger Mobile onboarding screens",
    "Updated the Scriptor empty states",
    "Ran {n} usability sessions on the citation picker",
    "Prepared icons for the Ledger Mobile release",
    "Reviewed the website refresh with Imran",
    "Made the Scriptor dark mode colours pass contrast checks (SCR-41)",
    "Drew the flow for expense receipts on mobile",
    "Wrote the copy for the Scriptor pilot invite email",
  ],
};

const FALLBACK_POOL = [
  "Planned the week's work with the team",
  "Reviewed open cards and updated their status",
  "Wrote notes from the weekly sync",
];

/** Cards moved to Done, by project, for "Import from my cards". */
const DONE_CARDS: Record<string, string[]> = {
  prj_scriptor: [
    "SCR-42 Export to PDF",
    "SCR-38 Login rate limit",
    "SCR-35 Onboarding emails",
    "SCR-31 Citation picker keyboard support",
    "SCR-29 Board filters",
    "SCR-27 Dark mode contrast",
  ],
  prj_ledger: ["LDG-18 Offline sync conflicts", "LDG-15 Receipt upload", "LDG-12 Onboarding screens", "LDG-11 Release notes"],
  prj_monsoon: ["MON-9 Calibrate rain gauges", "MON-7 Replace sensor boards", "MON-6 Humidity data cleanup"],
  prj_bangla_nlp: ["BNC-14 Annotation guidelines", "BNC-12 Agreement check batch 6", "BNC-10 Deduplicate articles"],
  prj_website: ["WEB-8 Contact form", "WEB-6 Footer links"],
};

const OPERATIONS_CARDS = ["OPS-21 Payroll attendance", "OPS-19 Field trip transport", "OPS-17 Office lease renewal"];

// ---------- Mock: store ----------

export interface StoredVersion {
  id: string;
  kind: "submitted" | "edited";
  at: string;
  byId: string;
  lines: string[];
}

export interface StoredEntry {
  id: string;
  personId: string;
  weekId: string;
  lines: LogBookLine[];
  submittedAt: string | null;
  savedAt: string | null;
  versions: StoredVersion[];
}

let store: Map<string, StoredEntry> | null = null;

const key = (personId: string, weekId: string) => `${personId}:${weekId}`;

/** Stable small number from a string, so seeds look varied but never change. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const HOUR = 3_600_000;

/** Hours after Sunday 00:00 Dhaka when on-time logs go in: Wednesday evening and Thursday working hours. */
const ON_TIME_HOURS = [3 * 24 + 17, 3 * 24 + 18, 3 * 24 + 20, 3 * 24 + 21, 4 * 24 + 10, 4 * 24 + 11, 4 * 24 + 14, 4 * 24 + 15, 4 * 24 + 16, 4 * 24 + 17, 4 * 24 + 18, 4 * 24 + 20];
const EDIT_MERGE_MS = 15 * 60_000;

/** The week of FIXTURE_NOW. Seeds are relative to it. */
function fixtureWeek(): LogWeek {
  return logWeekFor(FIXTURE_NOW);
}

/** The Log Book started ten weeks before the fixture week's end: Sun 13 Sep 2026. */
function logBookStart(): LogWeek {
  return shiftLogWeek(fixtureWeek(), -9);
}

/** People who write a Log Book: active and not exempt. */
function writesLogBook(person: Person): boolean {
  return person.status === "active" && !person.logBookExempt;
}

/** The earliest week a person must log: the Log Book start, or their first full week. */
function firstWeekFor(person: Person): LogWeek {
  const start = logBookStart();
  const joined = logWeekFor(person.joinedAt);
  const firstFull = dhakaDayKey(person.joinedAt) === joined.id ? joined : shiftLogWeek(joined, 1);
  return firstFull.start.getTime() > start.start.getTime() ? firstFull : start;
}

/** Before the person started. The current week is always open, even in a joining week. */
function before(person: Person, week: LogWeek, now: Date): boolean {
  return week.start.getTime() < firstWeekFor(person).start.getTime() && week.id !== logWeekFor(now).id;
}

function linesFor(personId: string, back: number, count: number): string[] {
  const pool = LINE_POOLS[personId] ?? FALLBACK_POOL;
  const offset = (back * 3 + hash(personId)) % pool.length;
  return Array.from({ length: count }, (_, i) => {
    const text = pool[(offset + i) % pool.length] ?? "";
    const n = 3 + (hash(`${personId}${back}${i}`) % 9);
    return text.replace("{n}", String(/sentences|samples/.test(text) ? n * 40 : n));
  });
}

/** Spreads lines over the week's days, or puts them all on the day they were written. */
function toLines(personId: string, weekId: string, texts: string[], days: string[]): LogBookLine[] {
  return texts.map((text, i) => ({
    id: `ln_${personId.slice(4)}_${weekId.replaceAll("-", "")}_${i}`,
    text,
    day: days[Math.min(days.length - 1, Math.floor((i * days.length) / texts.length))],
  }));
}

function weekDays(week: LogWeek): string[] {
  return Array.from({ length: 5 }, (_, i) => dhakaDayKey(week.start.getTime() + i * 24 * HOUR + 6 * HOUR));
}

/** An earlier wording of a line: the first few words, as people often expand a line later. */
function earlierWording(text: string): string {
  const words = text.split(" ");
  return words.length > 6 ? words.slice(0, 4).join(" ") : text;
}

function seedEntry(person: Person, back: number): StoredEntry | null {
  const week = shiftLogWeek(fixtureWeek(), -back);
  const id = `lbe_${person.id.slice(4)}_${week.id.replaceAll("-", "")}`;
  const base = { id, personId: person.id, weekId: week.id, versions: [] as StoredVersion[] };

  if (back === 0) {
    const plan = THIS_WEEK[person.id] ?? { draftLines: 2 };
    if (plan.draftLines === 0) return null;
    const days = weekDays(week).slice(0, 3);
    const lines = toLines(person.id, week.id, linesFor(person.id, 0, plan.draftLines), days);
    if (plan.submittedHours === undefined) {
      return { ...base, lines, submittedAt: null, savedAt: new Date(week.start.getTime() + (50 + (hash(person.id) % 8)) * HOUR).toISOString() };
    }
    const at = new Date(week.start.getTime() + plan.submittedHours * HOUR).toISOString();
    return { ...base, lines, submittedAt: at, savedAt: at, versions: [{ id: `${id}_v1`, kind: "submitted", at, byId: person.id, lines: lines.map((l) => l.text) }] };
  }

  if ((MISSING_WEEKS_BACK[person.id] ?? []).includes(back)) {
    const draft = MISSING_DRAFT_LINES[person.id]?.[back] ?? 0;
    if (draft === 0) return null;
    const lines = toLines(person.id, week.id, linesFor(person.id, back, draft), weekDays(week).slice(0, 1));
    return { ...base, lines, submittedAt: null, savedAt: new Date(week.start.getTime() + 9 * HOUR).toISOString() };
  }

  const lateHours = LATE_WEEKS_BACK[person.id]?.[back];
  const submittedAt =
    lateHours !== undefined
      ? new Date(week.end.getTime() + lateHours * HOUR)
      : // On time: Wednesday evening or during Thursday.
        new Date(week.start.getTime() + ON_TIME_HOURS[hash(`${person.id}${back}`) % ON_TIME_HOURS.length]! * HOUR + (hash(person.id) % 50) * 60_000);
  const count = 3 + (hash(`${person.id}:${back}`) % 3);
  const texts = linesFor(person.id, back, count);
  const days = lateHours !== undefined ? [dhakaDayKey(submittedAt)] : weekDays(week);
  const lines = toLines(person.id, week.id, texts, days);

  const edits = EDITED_WEEKS_BACK[person.id]?.[back] ?? 0;
  const versions: StoredVersion[] = [];
  // The first submission had fewer lines and a shorter first line; each edit added one back.
  for (let v = 0; v <= edits; v++) {
    const shown = texts.slice(0, texts.length - (edits - v));
    const wording = v === 0 && edits > 0 ? [earlierWording(shown[0] ?? ""), ...shown.slice(1)] : shown;
    // First edit a few hours after submitting; a second one on the Monday after, during work hours.
    const at =
      v === 0
        ? submittedAt
        : v === edits && edits > 1
          ? new Date(Math.max(submittedAt.getTime() + 5 * HOUR, week.end.getTime() + (82 + (hash(person.id) % 6)) * HOUR))
          : new Date(submittedAt.getTime() + 3 * HOUR + (hash(`${person.id}${back}`) % 60) * 60_000);
    versions.push({ id: `${id}_v${v + 1}`, kind: v === 0 ? "submitted" : "edited", at: at.toISOString(), byId: person.id, lines: wording });
  }
  const last = versions.at(-1)?.at ?? submittedAt.toISOString();
  return { ...base, lines, submittedAt: submittedAt.toISOString(), savedAt: last, versions };
}

function seed(): Map<string, StoredEntry> {
  const map = new Map<string, StoredEntry>();
  for (const person of people.filter(writesLogBook)) {
    for (let back = 0; back < 10; back++) {
      const entry = seedEntry(person, back);
      if (entry) map.set(key(entry.personId, entry.weekId), entry);
    }
  }
  return map;
}

export function entries(): Map<string, StoredEntry> {
  store ??= seed();
  return store;
}

/** Tests only: back to the seeded data and the running clock. */
export function resetMockLogBook(): void {
  store = null;
  fixedNow = null;
}

// ---------- Mock: rules ----------

function toApiWeek(week: LogWeek): LogBookWeek {
  return { weekId: week.id, start: week.start.toISOString(), end: week.end.toISOString() };
}

function findPerson(personId: string): Person {
  const person = people.find((p) => p.id === personId);
  if (!person) notFound("That person");
  return person;
}

/** The person whose log is asked for. Someone else's needs Admin or Superadmin. */
function subject(personId: string | undefined): Person {
  const who = viewer();
  if (!personId || personId === who.id) return who;
  requireLevel("admin", "You can only read your own Log Book.");
  return findPerson(personId);
}

/** The week from an id, checked: a real date, not in the future. Defaults to this week. */
function resolveWeek(weekId: string | undefined, now: Date): LogWeek {
  if (weekId === undefined || weekId === "current") return logWeekFor(now);
  const week = parseLogWeekId(weekId);
  if (!week) invalid("That week is not a date. Use the Sunday that starts it, like 2026-11-15.", { weekId });
  if (isFutureLogWeek(week, now)) invalid("Future weeks cannot be logged yet.", { weekId });
  return week;
}

function statusOf(person: Person, week: LogWeek, entry: StoredEntry | undefined, now: Date): LogBookStatus {
  if (person.logBookExempt) return "exempt";
  if (entry?.submittedAt) return isLate(week, entry.submittedAt) ? "late" : "submitted";
  return isLogWeekOver(week, now) ? "missing" : "draft";
}

function editCountOf(entry: StoredEntry | undefined): number {
  return Math.max(0, (entry?.versions.length ?? 0) - 1);
}

function toEntry(person: Person, week: LogWeek, entry: StoredEntry | undefined, now: Date): LogBookEntry {
  const own = person.id === viewer().id;
  return {
    ...toApiWeek(week),
    id: entry?.id ?? null,
    person: personRef(person.id),
    status: statusOf(person, week, entry, now),
    lines: entry?.lines ?? [],
    submittedAt: entry?.submittedAt ?? null,
    savedAt: entry?.savedAt ?? null,
    editCount: editCountOf(entry),
    autoFilled: false,
    editable: own && !person.logBookExempt && person.status === "active",
    firstWeekId: firstWeekFor(person).id,
    now: now.toISOString(),
  };
}

/** Ended weeks with nothing submitted, oldest first. */
function missingFor(person: Person, now: Date): LogWeek[] {
  if (!writesLogBook(person)) return [];
  const out: LogWeek[] = [];
  for (let week = firstWeekFor(person); isLogWeekOver(week, now); week = shiftLogWeek(week, 1)) {
    if (!entries().get(key(person.id, week.id))?.submittedAt) out.push(week);
  }
  return out;
}

/** Missing weeks for a fixture person, at the mock's "now". Shared with the notifications mock. */
export function mockMissingWeeksFor(personId: string): LogBookWeek[] {
  const person = people.find((p) => p.id === personId);
  return person ? missingFor(person, mockLogBookNow()).map(toApiWeek) : [];
}

/** Checks the signed-in person may write this week and returns it. */
function writableWeek(weekId: string, now: Date): { who: Person; week: LogWeek } {
  const who = viewer();
  if (who.logBookExempt) throw new ApiError("forbidden", "You are exempt from the Log Book, so there is nothing to write.", 403);
  const week = resolveWeek(weekId, now);
  if (before(who, week, now)) {
    invalid("This week is before your Log Book started.", { weekId });
  }
  return { who, week };
}

function cleanLines(input: LogBookSaveInput["lines"], existing: LogBookLine[], today: string): LogBookLine[] {
  if (!Array.isArray(input)) invalid("Send the lines as a list.");
  if (input.length > 60) invalid("A week can have at most 60 lines. Merge some lines.");
  const known = new Map(existing.map((l) => [l.id, l]));
  return input
    .map((line) => ({ id: String(line.id || newId("ln")), text: String(line.text ?? "").replace(/\s+/g, " ").trim() }))
    .filter((line) => line.text !== "")
    .map((line) => {
      if (line.text.length > 500) invalid("Keep each line under 500 characters. Split long lines in two.");
      return { ...line, day: known.get(line.id)?.day ?? today };
    });
}

function sameTexts(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((text, i) => text === b[i]);
}

function upsert(who: Person, week: LogWeek): StoredEntry {
  const k = key(who.id, week.id);
  let entry = entries().get(k);
  if (!entry) {
    entry = { id: newId("lbe"), personId: who.id, weekId: week.id, lines: [], submittedAt: null, savedAt: null, versions: [] };
    entries().set(k, entry);
  }
  return entry;
}

function suggestionsFor(person: Person, week: LogWeek): LogBookSuggestion[] {
  const projects = projectSeeds.filter((p) => (p.memberIds as readonly string[]).includes(person.id));
  const cards = projects.flatMap((p) => (DONE_CARDS[p.id] ?? []).map((card) => ({ card, projectName: p.name })));
  const pool = cards.length > 0 ? cards : OPERATIONS_CARDS.map((card) => ({ card, projectName: "Operations" }));
  const start = hash(`${person.id}${week.id}`) % pool.length;
  const count = Math.min(3, pool.length);
  // A mix, as the real flow gives: approved, waiting for review, and still in progress.
  const stages = ["done", "review", "progress", "todo"] as const;
  return Array.from({ length: count }, (_, i) => {
    const { card, projectName } = pool[(start + i) % pool.length]!;
    const [cardId = card, ...title] = card.split(" ");
    const stage = stages[i % stages.length]!;
    const text = suggestionText({ reference: cardId, title: title.join(" "), projectName, stage, approvedBy: stage === "done" ? "Rafi Ahmed" : null });
    return { cardId, projectName, status: stage, text };
  });
}

function emptyTeam(count: number, now: Date): LogBookTeam {
  const weeks = recentLogWeeks(now, count);
  return {
    weeks: weeks.map(toApiWeek),
    currentWeekId: logWeekFor(now).id,
    rows: [],
    summary: { people: 0, submittedThisWeek: 0, lateThisWeek: 0, peopleMissing: 0, weeksMissing: 0 },
    now: now.toISOString(),
  };
}

function inEntity(person: Person, entity: "all" | EntityId | undefined): boolean {
  return !entity || entity === "all" || person.entityIds.includes(entity);
}

function buildTeam({ entity, weeks: count }: LogBookTeamQuery, now: Date): LogBookTeam {
  if (count !== 6 && count !== 10) invalid("Show 6 or 10 weeks.");
  const team = emptyTeam(count, now);
  const weeks = recentLogWeeks(now, count);
  const current = logWeekFor(now);
  const rows: LogBookGridRow[] = people
    .filter((p) => writesLogBook(p) && inEntity(p, entity))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((person) => {
      const first = firstWeekFor(person);
      const states: Record<string, LogBookGridState> = {};
      for (const week of weeks) {
        const entry = entries().get(key(person.id, week.id));
        if (week.start.getTime() < first.start.getTime()) states[week.id] = "exempt";
        else if (entry?.submittedAt) states[week.id] = isLate(week, entry.submittedAt) ? "late" : "submitted";
        else if (isFutureLogWeek(week, now)) states[week.id] = "future";
        else states[week.id] = isLogWeekOver(week, now) ? "missing" : "open";
      }
      const missing = missingFor(person, now);
      const { id, name, role, avatarUrl } = person;
      return {
        person: { id, name, role, avatarUrl, entityIds: person.entityIds, title: person.title },
        states,
        missingCount: missing.length,
        oldestMissingWeekId: missing[0]?.id ?? null,
      };
    });

  const lateThisWeek = rows.filter((row) =>
    [...entries().values()].some(
      (e) =>
        e.personId === row.person.id &&
        e.weekId !== current.id &&
        e.submittedAt !== null &&
        logWeekFor(e.submittedAt).id === current.id,
    ),
  ).length;

  return {
    ...team,
    rows,
    summary: {
      people: rows.length,
      submittedThisWeek: rows.filter((r) => r.states[current.id] === "submitted").length,
      lateThisWeek,
      peopleMissing: rows.filter((r) => r.missingCount > 0).length,
      weeksMissing: rows.reduce((sum, r) => sum + r.missingCount, 0),
    },
  };
}

function toVersion(version: StoredVersion, index: number, week: LogWeek): LogBookVersion {
  return {
    id: version.id,
    number: index + 1,
    kind: version.kind,
    at: version.at,
    by: personRef(version.byId),
    afterDeadline: isLate(week, version.at),
    lines: [...version.lines],
  };
}

/**
 * A read that checks permissions after the delay and the error switch, like the
 * real API, in both the normal and the "Empty lists" scenario.
 */
function guarded<C, T>(prepare: () => C, data: (context: C) => T, empty: (context: C) => T): Promise<T> {
  let context: { value: C } | undefined;
  const get = () => (context ??= { value: prepare() }).value;
  return mockList(
    () => data(get()),
    () => empty(get()),
  );
}

/** The person and week a read is about, checked. */
function readContext(personId: string | undefined, weekId: string | undefined) {
  const now = mockLogBookNow();
  const person = subject(personId);
  const week = resolveWeek(weekId, now);
  if (writesLogBook(person) && before(person, week, now)) {
    invalid("This week is before the Log Book started for this person.", { weekId });
  }
  return { now, person, week };
}

export function mockLogBookApi(): LogBookApi {
  return {
    missingWeeks: () =>
      mockList(
        () => missingFor(viewer(), mockLogBookNow()).map(toApiWeek),
        () => [],
      ),

    week: (query = {}) =>
      guarded(
        () => readContext(query.personId, query.weekId),
        ({ now, person, week }) => toEntry(person, week, entries().get(key(person.id, week.id)), now),
        // A person with nothing written yet.
        ({ now, person, week }) => toEntry(person, week, undefined, now),
      ),

    weeks: ({ personId, count }) =>
      guarded(
        () => ({ now: mockLogBookNow(), person: subject(personId) }),
        ({ now, person }) => {
          if (!writesLogBook(person)) return [];
          const first = firstWeekFor(person);
          return recentLogWeeks(now, Math.min(Math.max(1, count), 60))
            .filter((week) => week.start.getTime() >= first.start.getTime())
            .reverse()
            .map((week) => {
              const entry = entries().get(key(person.id, week.id));
              return {
                ...toApiWeek(week),
                status: statusOf(person, week, entry, now),
                lineCount: entry?.lines.length ?? 0,
                submittedAt: entry?.submittedAt ?? null,
                editCount: editCountOf(entry),
              };
            });
        },
        () => [],
      ),

    saveDraft: (input) =>
      mockWrite(() => {
        const now = mockLogBookNow();
        const { who, week } = writableWeek(input.weekId, now);
        const entry = upsert(who, week);
        const lines = cleanLines(input.lines, entry.lines, dhakaDayKey(now));
        if (entry.submittedAt) {
          if (lines.length === 0) invalid("A submitted log needs at least one line. Add a line, or keep the old ones.");
          const texts = lines.map((l) => l.text);
          const last = entry.versions.at(-1);
          if (!last || !sameTexts(last.lines, texts)) {
            // Edits within 15 minutes of the last edit are one version, so typing does not flood the history.
            const merge = last && last.kind === "edited" && last.byId === who.id && now.getTime() - Date.parse(last.at) < EDIT_MERGE_MS;
            if (merge) {
              last.lines = texts;
              last.at = now.toISOString();
            } else {
              entry.versions.push({ id: newId("lbv"), kind: "edited", at: now.toISOString(), byId: who.id, lines: texts });
            }
          }
        }
        entry.lines = lines;
        entry.savedAt = now.toISOString();
        return toEntry(who, week, entry, now);
      }),

    submit: (input) =>
      mockWrite(() => {
        const now = mockLogBookNow();
        const { who, week } = writableWeek(input.weekId, now);
        const entry = upsert(who, week);
        if (entry.submittedAt) conflict("This week is already submitted. Changes now save as you type.");
        const lines = cleanLines(input.lines, entry.lines, dhakaDayKey(now));
        if (lines.length === 0) invalid("Write at least one line to submit.");
        entry.lines = lines;
        entry.submittedAt = now.toISOString();
        entry.savedAt = now.toISOString();
        entry.versions = [{ id: newId("lbv"), kind: "submitted", at: now.toISOString(), byId: who.id, lines: lines.map((l) => l.text) }];
        return toEntry(who, week, entry, now);
      }),

    history: ({ weekId, personId }) =>
      guarded(
        () => readContext(personId, weekId),
        ({ person, week }) => (entries().get(key(person.id, week.id))?.versions ?? []).map((v, i) => toVersion(v, i, week)),
        () => [],
      ),

    team: (query) =>
      guarded(
        () => {
          requireLevel("admin", "Only Admins and Superadmins can see everyone's Log Book.");
          return mockLogBookNow();
        },
        (now) => buildTeam(query, now),
        (now) => emptyTeam(query.weeks, now),
      ),

    importFromCards: ({ weekId }) =>
      guarded(
        () => writableWeek(weekId, mockLogBookNow()),
        ({ who, week }) => suggestionsFor(who, week),
        () => [],
      ),

    remind: (input = {}) =>
      mockWrite(() => {
        requireLevel("superadmin", "Only Superadmins can send Log Book reminders.");
        const now = mockLogBookNow();
        const sent = people.filter((p) => writesLogBook(p) && inEntity(p, input.entity) && missingFor(p, now).length > 0).length;
        return { sent };
      }),
  };
}

// ---------- HTTP ----------

const enc = encodeURIComponent;

function base(personId?: string): string {
  return personId ? `/v1/users/${enc(personId)}/logbook` : "/v1/me/logbook";
}

export function httpLogBookApi(http: Http): LogBookApi {
  return {
    missingWeeks: () => http.get("/v1/me/logbook/missing"),
    week: ({ weekId, personId } = {}) => http.get(`${base(personId)}/${enc(weekId ?? "current")}`),
    weeks: ({ personId, count }) => http.get(`${base(personId)}${qs({ count })}`),
    saveDraft: ({ weekId, lines }) => http.put(`/v1/me/logbook/${enc(weekId)}`, { lines, submit: false }),
    submit: ({ weekId, lines }) => http.put(`/v1/me/logbook/${enc(weekId)}`, { lines, submit: true }),
    history: ({ weekId, personId }) => http.get(`${base(personId)}/${enc(weekId)}/history`),
    team: ({ entity, weeks }) => http.get(`/v1/logbook/grid${qs({ entity, weeks })}`),
    importFromCards: ({ weekId }) => http.get(`/v1/me/logbook/${enc(weekId)}/suggestions`),
    remind: (input = {}) => http.post("/v1/logbook/reminders", input),
  };
}
