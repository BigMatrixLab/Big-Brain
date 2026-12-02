import type { DashboardBudgetHead, DashboardCard, DashboardDocument, DashboardExpenseRequest, DashboardFund, DashboardLogBookCounts, DashboardLogBookRow, DashboardLogBookState, DashboardMeeting, EntityId, HomeLogBook, LogBookWeek, Person } from "@big-brain/types";
import { dhakaDayKey, dhakaToUtc, logWeekDays, logWeekFor, shiftLogWeek, type LogWeek } from "@big-brain/shared";
import { FIXTURE_NOW, people, personRef } from "../mock/fixtures";
import { mockMissingWeeksFor } from "./logbook";
import { mockCardsSnapshot, mockProjectsSnapshot, type MockCardSnapshot, type MockProjectSnapshot } from "./projects";

// ---------- Mock ----------

export const DAY_MS = 86_400_000;
export const NOW_MS = Date.parse(FIXTURE_NOW);
export const TODAY_KEY = dhakaDayKey(FIXTURE_NOW);
export const [Y, M, D] = TODAY_KEY.split("-").map(Number) as [number, number, number];

/** UTC ISO for a Dhaka wall-clock time, `days` after the fixture day. */
export function dhakaAt(days: number, time: string): string {
  const [h, m] = time.split(":").map(Number) as [number, number];
  return new Date(dhakaToUtc(Y, M, D, h, m).getTime() + days * DAY_MS).toISOString();
}

// Cards
//
// Every card comes from the Projects mock's live boards (through its exported
// snapshot functions), so Home and the dashboard always agree with the boards.

/** UTC ISO for 18:00 Dhaka on a Dhaka day ("2026-11-19"): due dates are the end of the working day. */
export function dueAtFromDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return dhakaToUtc(y, m, d, 18, 0).toISOString();
}

export interface CardView {
  card: MockCardSnapshot;
  project: MockProjectSnapshot;
}

/** Cards on active projects, with their project. */
export function liveCards(): CardView[] {
  const projects = new Map(mockProjectsSnapshot().map((p) => [p.id, p]));
  return mockCardsSnapshot().flatMap((card) => {
    const project = projects.get(card.projectId);
    return project && project.status === "active" ? [{ card, project }] : [];
  });
}

export function toCard({ card, project }: CardView): DashboardCard {
  return {
    id: card.id,
    ref: card.ref,
    title: card.title,
    // A project tagged both Company and Lab is listed under its first entity.
    project: { id: project.id, name: project.name, entityId: project.entityIds[0] ?? "solutions" },
    laneName: card.laneName,
    dueAt: card.dueOn === null ? null : dueAtFromDay(card.dueOn),
    assignees: card.assigneeIds.map(personRef),
    checklist: card.checklist.total > 0 ? card.checklist : undefined,
    commentCount: card.commentCount > 0 ? card.commentCount : undefined,
  };
}

/** Whole Dhaka days from the fixture day to the due day: negative when overdue. */
export function daysUntil(dueAt: string, now: string | number = FIXTURE_NOW): number {
  return Math.round((Date.parse(dhakaDayKey(dueAt)) - Date.parse(dhakaDayKey(now))) / DAY_MS);
}

export function isOpen(view: CardView): boolean {
  return !view.card.done;
}

/** Open and due before the fixture day (Dhaka). */
export function isOverdue(view: CardView): boolean {
  return isOpen(view) && view.card.dueOn !== null && view.card.dueOn < TODAY_KEY;
}

export function byDue(a: DashboardCard, b: DashboardCard): number {
  return (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999");
}

/** My open cards, overdue or due within 7 days, soonest first. */
export function myCards(who: Person): DashboardCard[] {
  return liveCards()
    .filter((v) => isOpen(v) && v.card.assigneeIds.includes(who.id) && v.card.dueOn !== null && daysUntil(dueAtFromDay(v.card.dueOn)) <= 7)
    .map(toCard)
    .sort(byDue);
}

// Meetings

export interface MeetingSeed {
  id: string;
  title: string;
  days: number;
  from: string;
  to: string;
  kind: DashboardMeeting["kind"];
  place?: string;
  projectId?: string;
  entityIds: EntityId[];
  organizerId: string;
  inviteeIds: string[] | "everyone";
}

export const scriptorTeam = ["usr_farhan", "usr_misbah", "usr_imran", "usr_karim", "usr_rafi"];

export const meetingSeeds: MeetingSeed[] = [
  { id: "mtg_standup", title: "Scriptor standup", days: 0, from: "09:30", to: "09:45", kind: "online", place: "Google Meet", projectId: "prj_scriptor", entityIds: ["solutions"], organizerId: "usr_farhan", inviteeIds: scriptorTeam },
  { id: "mtg_sync", title: "Scriptor weekly sync", days: 0, from: "11:00", to: "11:45", kind: "in-person", place: "Meeting room 2", projectId: "prj_scriptor", entityIds: ["solutions"], organizerId: "usr_farhan", inviteeIds: [...scriptorTeam, "usr_tanvir"] },
  { id: "mtg_monsoon", title: "Monsoon sensor review", days: 0, from: "15:00", to: "16:00", kind: "online", place: "Google Meet", projectId: "prj_monsoon", entityIds: ["lab"], organizerId: "usr_ayesha", inviteeIds: ["usr_ayesha", "usr_nadia", "usr_tahmina", "usr_rafi", "usr_monir"] },
  { id: "mtg_one_on_one", title: "Misbah and Farhan one to one", days: 1, from: "10:00", to: "10:30", kind: "online", place: "Google Meet", entityIds: ["solutions"], organizerId: "usr_farhan", inviteeIds: ["usr_farhan", "usr_misbah"] },
  { id: "mtg_ledger_demo", title: "Ledger Mobile demo", days: 1, from: "14:00", to: "15:00", kind: "in-person", place: "Meeting room 1", projectId: "prj_ledger", entityIds: ["solutions"], organizerId: "usr_rafi", inviteeIds: ["usr_rafi", "usr_misbah", "usr_karim", "usr_tanvir"] },
  { id: "mtg_nlp_planning", title: "Bangla NLP corpus planning", days: 4, from: "11:00", to: "12:00", kind: "in-person", place: "Lab room", projectId: "prj_bangla_nlp", entityIds: ["lab"], organizerId: "usr_tahmina", inviteeIds: ["usr_tahmina", "usr_nadia", "usr_ayesha", "usr_monir"] },
  { id: "mtg_month_close", title: "Finance month close", days: 4, from: "15:00", to: "16:00", kind: "in-person", place: "Meeting room 1", entityIds: ["solutions", "lab"], organizerId: "usr_tanvir", inviteeIds: ["usr_tanvir", "usr_monir"] },
  { id: "mtg_town_hall_nov", title: "Monthly town hall", days: 5, from: "16:00", to: "17:00", kind: "in-person", place: "Main hall", entityIds: ["solutions", "lab"], organizerId: "usr_tanvir", inviteeIds: "everyone" },
  { id: "mtg_review", title: "Lab quarterly review", days: 8, from: "15:00", to: "16:30", kind: "in-person", place: "Lab room", entityIds: ["lab"], organizerId: "usr_rafi", inviteeIds: ["usr_rafi", "usr_ayesha", "usr_nadia", "usr_tahmina", "usr_monir", "usr_tanvir"] },
];

export const activePeople = () => people.filter((p) => p.status === "active");

export function invitees(seed: MeetingSeed): string[] {
  return seed.inviteeIds === "everyone" ? activePeople().map((p) => p.id) : seed.inviteeIds;
}

export function toMeeting(seed: MeetingSeed): DashboardMeeting {
  const project = seed.projectId ? mockProjectsSnapshot().find((p) => p.id === seed.projectId) : undefined;
  return {
    id: seed.id,
    title: seed.title,
    start: dhakaAt(seed.days, seed.from),
    end: dhakaAt(seed.days, seed.to),
    kind: seed.kind,
    place: seed.place,
    project: project ? { id: project.id, name: project.name } : undefined,
    entityIds: seed.entityIds,
    organizer: personRef(seed.organizerId),
    inviteeCount: invitees(seed).length,
  };
}

/** Today (Dhaka) and the next 7 days. */
export function inWindow(seed: MeetingSeed): boolean {
  return seed.days >= 0 && Date.parse(dhakaAt(seed.days, seed.from)) < NOW_MS + 7 * DAY_MS;
}

// Log Book

export const CURRENT_WEEK = logWeekFor(FIXTURE_NOW);

/** Weeks back (1 = last week) each person submitted after the deadline. */
export const LATE_WEEKS_BACK: Record<string, number[]> = {
  usr_karim: [2],
  usr_ayesha: [4],
  usr_sadia: [1],
  usr_tahmina: [5],
  usr_farhan: [3],
};

/** This week so far: who has submitted, and who has a draft with lines on which days (0 = Sunday). */
export const SUBMITTED_THIS_WEEK = new Set(["usr_farhan", "usr_ayesha", "usr_tahmina", "usr_tanvir"]);
export const DRAFT_DAYS: Record<string, number[]> = { usr_misbah: [0, 1, 2], usr_nadia: [0], usr_imran: [1, 2], usr_rafi: [0, 1] };

export const mustLog = () => activePeople().filter((p) => !p.logBookExempt);

export function toApiWeek(week: LogWeek): LogBookWeek {
  return { weekId: week.id, start: week.start.toISOString(), end: week.end.toISOString() };
}

/** The last six weeks, oldest first. */
export function sixWeeks(): LogWeek[] {
  return Array.from({ length: 6 }, (_, i) => shiftLogWeek(CURRENT_WEEK, i - 5));
}

/** One person's Log Book state for a week, from the fixtures. */
export function mockLogBookState(personId: string, week: LogWeek): DashboardLogBookState {
  const who = people.find((p) => p.id === personId);
  if (!who || who.logBookExempt) return "exempt";
  if (week.start.getTime() > NOW_MS) return "future";
  if (week.id === CURRENT_WEEK.id) {
    if (SUBMITTED_THIS_WEEK.has(personId)) return "submitted";
    return NOW_MS > week.end.getTime() ? "missing" : "open";
  }
  if (mockMissingWeeksFor(personId).some((w) => w.weekId === week.id)) return "missing";
  const back = Math.round((CURRENT_WEEK.start.getTime() - week.start.getTime()) / (7 * DAY_MS));
  if (LATE_WEEKS_BACK[personId]?.includes(back)) return "late";
  return "submitted";
}

export function homeLogBook(who: Person): HomeLogBook | null {
  if (who.logBookExempt) return null;
  const days = logWeekDays(CURRENT_WEEK).filter((key) => key <= TODAY_KEY);
  const submitted = SUBMITTED_THIS_WEEK.has(who.id);
  const draftDays = (DRAFT_DAYS[who.id] ?? []).map((i) => days[i]).filter((key): key is string => Boolean(key));
  const loggedDays = submitted ? days : draftDays;
  return {
    week: toApiWeek(CURRENT_WEEK),
    state: submitted ? "submitted" : draftDays.length > 0 ? "draft" : "not_started",
    loggedDays,
    lineCount: loggedDays.length * 2 + (submitted ? 1 : 0),
    submittedAt: submitted ? dhakaAt(-1, "17:40") : null,
    missingWeeks: mockMissingWeeksFor(who.id),
  };
}

export function countWeek(rows: DashboardLogBookRow[], weekId: string): DashboardLogBookCounts {
  const counts: DashboardLogBookCounts = { weekId, submitted: 0, late: 0, missing: 0, open: 0, expected: 0 };
  for (const row of rows) {
    const state = row.weeks[weekId];
    if (!state || state === "exempt" || state === "future") continue;
    counts.expected += 1;
    if (state === "submitted") counts.submitted += 1;
    else if (state === "late") counts.late += 1;
    else if (state === "missing") counts.missing += 1;
    else if (state === "open") counts.open += 1;
  }
  return counts;
}

// Finance, approvals and documents (Superadmin only)

export const lakh = (taka: number) => taka * 1_00_000 * 100;

export function head(id: string, name: string, allocatedTaka: number, spentTaka: number): DashboardBudgetHead {
  return { id, name, allocatedPoisha: allocatedTaka * 100, spentPoisha: spentTaka * 100 };
}

export function fund(f: Omit<DashboardFund, "spentPoisha">): DashboardFund {
  return { ...f, spentPoisha: f.heads.reduce((sum, h) => sum + h.spentPoisha, 0) };
}

export const funds: DashboardFund[] = [
  fund({
    id: "fnd_monsoon_grant",
    name: "Monsoon Sensors grant",
    entityId: "lab",
    kind: "Grant",
    totalPoisha: lakh(45),
    closedThrough: "2026-10",
    heads: [
      head("bh_mon_salaries", "Salaries", 25_00_000, 14_20_000),
      head("bh_mon_equipment", "Equipment", 12_00_000, 9_84_500),
      head("bh_mon_travel", "Field travel", 5_00_000, 5_36_250),
      head("bh_mon_consumables", "Consumables", 3_00_000, 1_12_800),
    ],
  }),
  fund({
    id: "fnd_lab_general",
    name: "Lab general fund",
    entityId: "lab",
    kind: "Internal",
    totalPoisha: lakh(10),
    closedThrough: "2026-10",
    heads: [head("bh_lab_materials", "Lab materials", 6_00_000, 2_45_300), head("bh_lab_other", "Other costs", 4_00_000, 88_150)],
  }),
  fund({
    id: "fnd_scriptor_client",
    name: "Scriptor client payment",
    entityId: "solutions",
    kind: "Client payment",
    totalPoisha: lakh(18),
    closedThrough: "2026-10",
    heads: [
      head("bh_scr_salaries", "Salaries", 12_00_000, 7_50_000),
      head("bh_scr_software", "Software and hosting", 3_00_000, 1_21_640),
      head("bh_scr_travel", "Travel", 1_00_000, 38_900),
      head("bh_scr_contingency", "Contingency", 2_00_000, 0),
    ],
  }),
  fund({
    id: "fnd_solutions_operating",
    name: "Company operating fund",
    entityId: "solutions",
    kind: "Investment",
    totalPoisha: lakh(30),
    closedThrough: "2026-10",
    heads: [
      head("bh_ops_salaries", "Salaries", 20_00_000, 13_40_000),
      head("bh_ops_office", "Office rent", 6_00_000, 4_50_000),
      head("bh_ops_equipment", "Equipment", 4_00_000, 1_96_400),
    ],
  }),
];

export const pendingRequests: DashboardExpenseRequest[] = [
  { id: "exp_199", reference: "EXP-0199", purpose: "USB test devices", amountPoisha: 8_900_00, requester: personRef("usr_imran"), submittedAt: dhakaAt(-21, "13:10"), project: { id: "prj_scriptor", name: "Scriptor" }, entityId: "solutions" },
  { id: "exp_201", reference: "EXP-0201", purpose: "Field visit to Sylhet", amountPoisha: 3_450_00, requester: personRef("usr_nadia"), submittedAt: dhakaAt(-9, "12:20"), project: { id: "prj_monsoon", name: "Monsoon Sensors" }, entityId: "lab" },
  { id: "exp_203", reference: "EXP-0203", purpose: "SIM cards for device testing", amountPoisha: 1_200_00, requester: personRef("usr_karim"), submittedAt: dhakaAt(-2, "16:05"), project: { id: "prj_ledger", name: "Ledger Mobile" }, entityId: "solutions" },
  { id: "exp_204", reference: "EXP-0204", purpose: "Lab reagents", amountPoisha: 12_500_00, requester: personRef("usr_ayesha"), submittedAt: dhakaAt(0, "09:18"), entityId: "lab" },
];

export const recentDocuments: DashboardDocument[] = [
  { id: "doc_sol_118", title: "Experience certificate", kind: "experience-certificate", referenceNumber: "SOL-2026-118", entityId: "solutions", issuedAt: dhakaAt(-2, "10:15"), issuedTo: personRef("usr_jamal") },
  { id: "doc_lab_047", title: "Offer letter", kind: "offer-letter", referenceNumber: "LAB-2026-047", entityId: "lab", issuedAt: dhakaAt(-3, "15:40"), issuedTo: personRef("usr_ruma") },
  { id: "doc_sol_117", title: "Payment voucher, office rent November", kind: "payment-voucher", referenceNumber: "SOL-2026-117", entityId: "solutions", issuedAt: dhakaAt(-6, "11:05"), issuedTo: personRef("usr_sadia") },
  { id: "doc_lab_046", title: "Salary certificate", kind: "salary-certificate", referenceNumber: "LAB-2026-046", entityId: "lab", issuedAt: dhakaAt(-9, "12:30"), issuedTo: personRef("usr_tahmina") },
  { id: "doc_sol_115", title: "Invoice, Scriptor milestone 3", kind: "invoice", referenceNumber: "SOL-2026-115", entityId: "solutions", issuedAt: dhakaAt(-12, "16:20"), issuedTo: personRef("usr_farhan") },
];

// Projects
