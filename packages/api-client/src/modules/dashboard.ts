import type {
  DashboardBudgetHead,
  DashboardCard,
  DashboardDocument,
  DashboardEntityFilter,
  DashboardExpenseRequest,
  DashboardFund,
  DashboardLogBookCounts,
  DashboardLogBookRow,
  DashboardLogBookState,
  DashboardMeeting,
  DashboardProject,
  DashboardProjectStatus,
  DashboardTeamMember,
  EntityDashboard,
  EntityDashboardQuery,
  EntityId,
  HomeLogBook,
  HomeSummary,
  LogBookWeek,
  Person,
} from "@big-brain/types";
import { dhakaDayKey, dhakaToUtc, logWeekDays, logWeekFor, shiftLogWeek, type LogWeek } from "@big-brain/shared";
import type { Http } from "../http";
import { qs } from "../http";
import { FIXTURE_NOW, people, personRef, projectSeeds } from "../mock/fixtures";
import { hasLevel, invalid, mockList, requireLevel, viewer } from "../mock/transport";
import { mockMissingWeeksFor } from "./logbook";
import { mockUnreadNotificationCount } from "./notifications";

export interface DashboardApi {
  /** Home for the signed-in person: my cards, this week's log, meetings, unread count, approvals (Superadmin). */
  home(): Promise<HomeSummary>;
  /** The entity dashboard. Admins and Superadmins; finance, approvals and documents only for Superadmins. */
  entity(query?: EntityDashboardQuery): Promise<EntityDashboard>;
}

// ---------- Mock ----------

const DAY_MS = 86_400_000;
const NOW_MS = Date.parse(FIXTURE_NOW);
const TODAY_KEY = dhakaDayKey(FIXTURE_NOW);
const [Y, M, D] = TODAY_KEY.split("-").map(Number) as [number, number, number];

/** UTC ISO for a Dhaka wall-clock time, `days` after the fixture day. */
function dhakaAt(days: number, time: string): string {
  const [h, m] = time.split(":").map(Number) as [number, number];
  return new Date(dhakaToUtc(Y, M, D, h, m).getTime() + days * DAY_MS).toISOString();
}

/** Due dates are the end of the working day, 18:00 Dhaka. */
const due = (days: number) => dhakaAt(days, "18:00");

const projectById = new Map<string, (typeof projectSeeds)[number]>(projectSeeds.map((p) => [p.id, p]));

interface CardSeed {
  id: string;
  ref: string;
  title: string;
  projectId: string;
  lane: "Backlog" | "In progress" | "Review" | "Done";
  dueDays: number | null;
  assigneeIds: string[];
  checklist?: [number, number];
  comments?: number;
}

/** Cards across the shared projects, due relative to the fixture day. */
const cardSeeds: CardSeed[] = [
  { id: "crd_scr42", ref: "SCR-42", title: "Export to PDF", projectId: "prj_scriptor", lane: "In progress", dueDays: 1, assigneeIds: ["usr_misbah"], checklist: [2, 5], comments: 3 },
  { id: "crd_scr38", ref: "SCR-38", title: "Login rate limit", projectId: "prj_scriptor", lane: "Review", dueDays: -2, assigneeIds: ["usr_imran"], comments: 4 },
  { id: "crd_scr35", ref: "SCR-35", title: "Onboarding emails", projectId: "prj_scriptor", lane: "In progress", dueDays: -3, assigneeIds: ["usr_misbah", "usr_karim"], checklist: [3, 4], comments: 2 },
  { id: "crd_scr44", ref: "SCR-44", title: "Audit log filters", projectId: "prj_scriptor", lane: "Backlog", dueDays: 4, assigneeIds: ["usr_misbah"] },
  { id: "crd_scr40", ref: "SCR-40", title: "Dark mode polish", projectId: "prj_scriptor", lane: "In progress", dueDays: -5, assigneeIds: ["usr_karim"], comments: 6 },
  { id: "crd_scr46", ref: "SCR-46", title: "Session list on settings page", projectId: "prj_scriptor", lane: "In progress", dueDays: 2, assigneeIds: ["usr_farhan"], checklist: [1, 3] },
  { id: "crd_scr29", ref: "SCR-29", title: "Release checklist for 1.4", projectId: "prj_scriptor", lane: "Review", dueDays: 0, assigneeIds: ["usr_farhan", "usr_rafi"], checklist: [6, 8] },
  { id: "crd_scr31", ref: "SCR-31", title: "Search filters", projectId: "prj_scriptor", lane: "Done", dueDays: -6, assigneeIds: ["usr_misbah"] },
  { id: "crd_ldg19", ref: "LDG-19", title: "Offline sync", projectId: "prj_ledger", lane: "In progress", dueDays: 6, assigneeIds: ["usr_misbah"], comments: 1 },
  { id: "crd_ldg21", ref: "LDG-21", title: "Receipt scanner", projectId: "prj_ledger", lane: "In progress", dueDays: -4, assigneeIds: ["usr_rafi", "usr_karim"], checklist: [2, 6] },
  { id: "crd_ldg14", ref: "LDG-14", title: "App icon", projectId: "prj_ledger", lane: "Done", dueDays: -12, assigneeIds: ["usr_karim"] },
  { id: "crd_ldg23", ref: "LDG-23", title: "Play Store listing", projectId: "prj_ledger", lane: "Backlog", dueDays: 3, assigneeIds: ["usr_rafi"] },
  { id: "crd_ldg24", ref: "LDG-24", title: "Sign the testing vendor contract", projectId: "prj_ledger", lane: "Review", dueDays: 2, assigneeIds: ["usr_tanvir"], comments: 2 },
  { id: "crd_mon12", ref: "MON-12", title: "Sensor data export", projectId: "prj_monsoon", lane: "In progress", dueDays: -1, assigneeIds: ["usr_nadia"], comments: 2 },
  { id: "crd_mon8", ref: "MON-8", title: "Calibrate rain gauge", projectId: "prj_monsoon", lane: "Review", dueDays: 2, assigneeIds: ["usr_ayesha"], checklist: [4, 5] },
  { id: "crd_mon15", ref: "MON-15", title: "Field visit report, Sylhet", projectId: "prj_monsoon", lane: "Review", dueDays: -8, assigneeIds: ["usr_ayesha", "usr_nadia"], comments: 5 },
  { id: "crd_mon16", ref: "MON-16", title: "Battery life test", projectId: "prj_monsoon", lane: "Backlog", dueDays: 5, assigneeIds: ["usr_tahmina"] },
  { id: "crd_bnl7", ref: "BNL-7", title: "Tokenizer benchmark", projectId: "prj_bangla_nlp", lane: "In progress", dueDays: -2, assigneeIds: ["usr_tahmina"], checklist: [1, 4] },
  { id: "crd_bnl9", ref: "BNL-9", title: "Annotation guide", projectId: "prj_bangla_nlp", lane: "In progress", dueDays: 1, assigneeIds: ["usr_nadia"] },
  { id: "crd_bnl10", ref: "BNL-10", title: "Corpus licence check", projectId: "prj_bangla_nlp", lane: "Backlog", dueDays: 9, assigneeIds: ["usr_ayesha"] },
];

function toCard(seed: CardSeed): DashboardCard {
  const project = projectById.get(seed.projectId);
  if (!project) throw new Error(`Unknown project ${seed.projectId}`);
  return {
    id: seed.id,
    ref: seed.ref,
    title: seed.title,
    project: { id: project.id, name: project.name, entityId: project.entityId },
    laneName: seed.lane,
    dueAt: seed.dueDays === null ? null : due(seed.dueDays),
    assignees: seed.assigneeIds.map(personRef),
    checklist: seed.checklist ? { done: seed.checklist[0], total: seed.checklist[1] } : undefined,
    commentCount: seed.comments,
  };
}

/** Whole Dhaka days from the fixture day to the due day: negative when overdue. */
export function daysUntil(dueAt: string, now: string | number = FIXTURE_NOW): number {
  return Math.round((Date.parse(dhakaDayKey(dueAt)) - Date.parse(dhakaDayKey(now))) / DAY_MS);
}

function isOpen(seed: CardSeed): boolean {
  return seed.lane !== "Done";
}

function isOverdue(seed: CardSeed): boolean {
  return isOpen(seed) && seed.dueDays !== null && daysUntil(due(seed.dueDays)) < 0;
}

function byDue(a: DashboardCard, b: DashboardCard): number {
  return (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999");
}

/** My open cards, overdue or due within 7 days, soonest first. */
function myCards(who: Person): DashboardCard[] {
  return cardSeeds
    .filter((c) => isOpen(c) && c.assigneeIds.includes(who.id) && c.dueDays !== null && daysUntil(due(c.dueDays)) <= 7)
    .map(toCard)
    .sort(byDue);
}

// Meetings

interface MeetingSeed {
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

const scriptorTeam = ["usr_farhan", "usr_misbah", "usr_imran", "usr_karim", "usr_rafi"];

const meetingSeeds: MeetingSeed[] = [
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

const activePeople = () => people.filter((p) => p.status === "active");

function invitees(seed: MeetingSeed): string[] {
  return seed.inviteeIds === "everyone" ? activePeople().map((p) => p.id) : seed.inviteeIds;
}

function toMeeting(seed: MeetingSeed): DashboardMeeting {
  const project = seed.projectId ? projectById.get(seed.projectId) : undefined;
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
function inWindow(seed: MeetingSeed): boolean {
  return seed.days >= 0 && Date.parse(dhakaAt(seed.days, seed.from)) < NOW_MS + 7 * DAY_MS;
}

// Log Book

const CURRENT_WEEK = logWeekFor(FIXTURE_NOW);

/** Weeks back (1 = last week) each person submitted after the deadline. */
const LATE_WEEKS_BACK: Record<string, number[]> = {
  usr_karim: [2],
  usr_ayesha: [4],
  usr_sadia: [1],
  usr_tahmina: [5],
  usr_farhan: [3],
};

/** This week so far: who has submitted, and who has a draft with lines on which days (0 = Sunday). */
const SUBMITTED_THIS_WEEK = new Set(["usr_farhan", "usr_ayesha", "usr_tahmina", "usr_tanvir"]);
const DRAFT_DAYS: Record<string, number[]> = { usr_misbah: [0, 1, 2], usr_nadia: [0], usr_imran: [1, 2], usr_rafi: [0, 1] };

const mustLog = () => activePeople().filter((p) => !p.logBookExempt);

function toApiWeek(week: LogWeek): LogBookWeek {
  return { weekId: week.id, start: week.start.toISOString(), end: week.end.toISOString() };
}

/** The last six weeks, oldest first. */
function sixWeeks(): LogWeek[] {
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

function homeLogBook(who: Person): HomeLogBook | null {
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

function countWeek(rows: DashboardLogBookRow[], weekId: string): DashboardLogBookCounts {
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

const lakh = (taka: number) => taka * 1_00_000 * 100;

function head(id: string, name: string, allocatedTaka: number, spentTaka: number): DashboardBudgetHead {
  return { id, name, allocatedPoisha: allocatedTaka * 100, spentPoisha: spentTaka * 100 };
}

function fund(f: Omit<DashboardFund, "spentPoisha">): DashboardFund {
  return { ...f, spentPoisha: f.heads.reduce((sum, h) => sum + h.spentPoisha, 0) };
}

const funds: DashboardFund[] = [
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
    name: "Solutions operating fund",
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

const pendingRequests: DashboardExpenseRequest[] = [
  { id: "exp_199", reference: "EXP-0199", purpose: "USB test devices", amountPoisha: 8_900_00, requester: personRef("usr_imran"), submittedAt: dhakaAt(-21, "13:10"), project: { id: "prj_scriptor", name: "Scriptor" }, entityId: "solutions" },
  { id: "exp_201", reference: "EXP-0201", purpose: "Field visit to Sylhet", amountPoisha: 3_450_00, requester: personRef("usr_nadia"), submittedAt: dhakaAt(-9, "12:20"), project: { id: "prj_monsoon", name: "Monsoon Sensors" }, entityId: "lab" },
  { id: "exp_203", reference: "EXP-0203", purpose: "SIM cards for device testing", amountPoisha: 1_200_00, requester: personRef("usr_karim"), submittedAt: dhakaAt(-2, "16:05"), project: { id: "prj_ledger", name: "Ledger Mobile" }, entityId: "solutions" },
  { id: "exp_204", reference: "EXP-0204", purpose: "Lab reagents", amountPoisha: 12_500_00, requester: personRef("usr_ayesha"), submittedAt: dhakaAt(0, "09:18"), entityId: "lab" },
];

const recentDocuments: DashboardDocument[] = [
  { id: "doc_sol_118", title: "Experience certificate", kind: "experience-certificate", referenceNumber: "SOL-2026-118", entityId: "solutions", issuedAt: dhakaAt(-2, "10:15"), issuedTo: personRef("usr_jamal") },
  { id: "doc_lab_047", title: "Offer letter", kind: "offer-letter", referenceNumber: "LAB-2026-047", entityId: "lab", issuedAt: dhakaAt(-3, "15:40"), issuedTo: personRef("usr_ruma") },
  { id: "doc_sol_117", title: "Payment voucher, office rent November", kind: "payment-voucher", referenceNumber: "SOL-2026-117", entityId: "solutions", issuedAt: dhakaAt(-6, "11:05"), issuedTo: personRef("usr_sadia") },
  { id: "doc_lab_046", title: "Salary certificate", kind: "salary-certificate", referenceNumber: "LAB-2026-046", entityId: "lab", issuedAt: dhakaAt(-9, "12:30"), issuedTo: personRef("usr_tahmina") },
  { id: "doc_sol_115", title: "Invoice, Scriptor milestone 3", kind: "invoice", referenceNumber: "SOL-2026-115", entityId: "solutions", issuedAt: dhakaAt(-12, "16:20"), issuedTo: personRef("usr_farhan") },
];

// Projects

const OVERSEERS: Record<string, string> = {
  prj_scriptor: "usr_tanvir",
  prj_ledger: "usr_tanvir",
  prj_monsoon: "usr_monir",
  prj_bangla_nlp: "usr_monir",
};

/** Project health from its overdue cards: none is on track, one is at risk, more is behind. */
export function projectStatus(overdueCards: number): DashboardProjectStatus {
  if (overdueCards === 0) return "on_track";
  return overdueCards === 1 ? "at_risk" : "behind";
}

function toProject(seed: (typeof projectSeeds)[number]): DashboardProject {
  const cards = cardSeeds.filter((c) => c.projectId === seed.id);
  const overdue = cards.filter(isOverdue).length;
  const overseer = OVERSEERS[seed.id];
  return {
    id: seed.id,
    name: seed.name,
    entityId: seed.entityId,
    status: projectStatus(overdue),
    lead: personRef(seed.leadId),
    overseer: overseer ? personRef(overseer) : null,
    memberCount: seed.memberIds.length,
    openCards: cards.filter(isOpen).length,
    overdueCards: overdue,
  };
}

// Builders

const LEVEL_ORDER: Record<Person["level"], number> = { superadmin: 0, admin: 1, member: 2 };

function inEntity(entityIds: readonly EntityId[], entity: DashboardEntityFilter): boolean {
  return entity === "all" || entityIds.includes(entity);
}

function parseEntity(raw: unknown): DashboardEntityFilter {
  if (raw === undefined) return "all";
  if (raw === "all" || raw === "solutions" || raw === "lab") return raw;
  return invalid("Entity must be all, solutions or lab.", { entity: raw });
}

function buildHome(who: Person, unreadNotifications: number): HomeSummary {
  const mine = meetingSeeds.filter((m) => inWindow(m) && (m.organizerId === who.id || invitees(m).includes(who.id))).map(toMeeting);
  const waiting = [...pendingRequests].sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));
  return {
    myCards: myCards(who),
    logBook: homeLogBook(who),
    meetingsToday: mine.filter((m) => dhakaDayKey(m.start) === TODAY_KEY),
    meetingsUpcoming: mine.filter((m) => dhakaDayKey(m.start) !== TODAY_KEY),
    unreadNotifications,
    approvals: hasLevel("superadmin", who)
      ? { count: waiting.length, totalPoisha: waiting.reduce((sum, r) => sum + r.amountPoisha, 0), waiting: waiting.slice(0, 3) }
      : null,
  };
}

function emptyHome(who: Person): HomeSummary {
  const log = homeLogBook(who);
  return {
    myCards: [],
    logBook: log ? { ...log, state: "not_started", loggedDays: [], lineCount: 0, submittedAt: null, missingWeeks: [] } : null,
    meetingsToday: [],
    meetingsUpcoming: [],
    unreadNotifications: 0,
    approvals: hasLevel("superadmin", who) ? { count: 0, totalPoisha: 0, waiting: [] } : null,
  };
}

function buildEntity(who: Person, entity: DashboardEntityFilter): EntityDashboard {
  const superadmin = hasLevel("superadmin", who);
  const projects = projectSeeds.filter((p) => !("archived" in p && p.archived) && inEntity([p.entityId], entity));
  const projectIds = new Set<string>(projects.map((p) => p.id));
  const overdueCards = cardSeeds
    .filter((c) => projectIds.has(c.projectId) && isOverdue(c))
    .map(toCard)
    .sort(byDue);

  const weeks = sixWeeks();
  const rows: DashboardLogBookRow[] = mustLog()
    .filter((p) => inEntity(p.entityIds, entity))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({
      person: personRef(p.id),
      entityIds: p.entityIds,
      weeks: Object.fromEntries(weeks.map((w) => [w.id, mockLogBookState(p.id, w)])),
    }));

  const meetings = meetingSeeds.filter((m) => inWindow(m) && m.entityIds.some((e) => inEntity([e], entity))).map(toMeeting);

  const team: DashboardTeamMember[] = people
    .filter((p) => p.status !== "deactivated" && inEntity(p.entityIds, entity))
    .sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level] || a.name.localeCompare(b.name))
    .map((p) => ({
      person: personRef(p.id),
      level: p.level,
      title: p.title,
      entityIds: p.entityIds,
      status: p.status === "invited" ? "invited" : "active",
    }));

  const lastWeek = shiftLogWeek(CURRENT_WEEK, -1);
  return {
    entity,
    stats: {
      activeProjects: projects.length,
      overdueCards: overdueCards.length,
      logBook: countWeek(rows, CURRENT_WEEK.id),
      logBookLastWeek: countWeek(rows, lastWeek.id),
      meetingsThisWeek: meetings.length,
      teamCount: team.filter((t) => t.status === "active").length,
    },
    projects: projects.map(toProject).sort((a, b) => a.name.localeCompare(b.name)),
    overdueCards,
    logBook: { weeks: weeks.map(toApiWeek), people: rows },
    meetings,
    team,
    finance: superadmin ? { funds: funds.filter((f) => inEntity([f.entityId], entity)) } : null,
    approvals: superadmin
      ? pendingRequests.filter((r) => inEntity([r.entityId], entity)).sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))
      : null,
    recentDocuments: superadmin
      ? recentDocuments.filter((d) => inEntity([d.entityId], entity)).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))
      : null,
  };
}

function emptyEntity(who: Person, entity: DashboardEntityFilter): EntityDashboard {
  const superadmin = hasLevel("superadmin", who);
  const zero = (weekId: string): DashboardLogBookCounts => ({ weekId, submitted: 0, late: 0, missing: 0, open: 0, expected: 0 });
  return {
    entity,
    stats: {
      activeProjects: 0,
      overdueCards: 0,
      logBook: zero(CURRENT_WEEK.id),
      logBookLastWeek: zero(shiftLogWeek(CURRENT_WEEK, -1).id),
      meetingsThisWeek: 0,
      teamCount: 0,
    },
    projects: [],
    overdueCards: [],
    logBook: { weeks: sixWeeks().map(toApiWeek), people: [] },
    meetings: [],
    team: [],
    finance: superadmin ? { funds: [] } : null,
    approvals: superadmin ? [] : null,
    recentDocuments: superadmin ? [] : null,
  };
}

const DASHBOARD_FORBIDDEN = "Only Admins and Superadmins can open the dashboard.";

export function mockDashboardApi(): DashboardApi {
  return {
    // The unread count comes from the notifications mock, so Home and the bell always agree.
    home: () =>
      mockList(
        () => buildHome(viewer(), mockUnreadNotificationCount()),
        () => emptyHome(viewer()),
      ),
    entity: (query = {}) =>
      mockList(
        () => {
          requireLevel("admin", DASHBOARD_FORBIDDEN);
          return buildEntity(viewer(), parseEntity(query.entity));
        },
        () => {
          requireLevel("admin", DASHBOARD_FORBIDDEN);
          return emptyEntity(viewer(), parseEntity(query.entity));
        },
      ),
  };
}

// ---------- HTTP ----------

export function httpDashboardApi(http: Http): DashboardApi {
  return {
    home: () => http.get("/v1/me/home"),
    entity: (query = {}) => http.get(`/v1/dashboard${qs({ entity: query.entity ?? "all" })}`),
  };
}
