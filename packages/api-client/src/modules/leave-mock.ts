import type {
  EntityId,
  LeaveRequestInput,
  Holiday,
  LeaveAdjustment,
  LeaveAttachment,
  LeaveBalance,
  LeaveCalendarEntry,
  LeaveHistoryEntry,
  LeavePart,
  LeaveRequest,
  LeaveStatus,
  LeaveType,
} from "@big-brain/types";
import { countLeaveHalfDays, dhakaDayKey, formatShortDayKey, leaveDaysLabel, leaveHalfDaysByYear, leaveYearOf, overBalanceMessage } from "@big-brain/shared";
import { ApiError } from "../errors";
import { FIXTURE_NOW, people, personRef } from "../mock/fixtures";
import { invalid, newId, notFound, nowIso, viewer } from "../mock/transport";
import { HOLIDAY_FIXTURES, LEAVE_REQUEST_FIXTURES, LEAVE_TYPE_FIXTURES } from "./leave-fixtures";

/*
 * The mock's leave rules: the same checks, counts, messages and permissions as apps/api/src/modules/leave.
 * "Today" in the mock is the fixtures' day (Wed 18 Nov 2026), so the demo data reads naturally.
 */

export const MOCK_TODAY = dhakaDayKey(FIXTURE_NOW);
export const ONLY = "Only Superadmins can do this.";

export interface RequestRow {
  id: string;
  userId: string;
  typeId: string;
  startOn: string;
  endOn: string;
  part: LeavePart;
  halfDays: number;
  reason: string;
  attachment: LeaveAttachment | null;
  coverUserId: string | null;
  status: LeaveStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  recordedBy: string | null;
  selfApproved: boolean;
  createdAt: string;
}

export interface LeaveState {
  types: LeaveType[];
  holidays: Holiday[];
  requests: RequestRow[];
  history: Map<string, LeaveHistoryEntry[]>;
  adjustments: Array<LeaveAdjustment & { userId: string }>;
  eligibility: Set<string>;
}

const ref = (id: string) => personRef(id);

export function createLeaveState(): LeaveState {
  const history = new Map<string, LeaveHistoryEntry[]>();
  const requests = LEAVE_REQUEST_FIXTURES.map((f): RequestRow => ({ ...f, attachment: null, coverUserId: null, recordedBy: null, selfApproved: false }));
  for (const r of requests) {
    const list: LeaveHistoryEntry[] = [];
    if (r.decidedBy && r.decidedAt) list.push({ id: `lvh_${r.id}_decided`, action: r.status === "declined" ? "declined" : "approved", summary: r.status === "declined" ? `Declined: ${r.decisionNote}` : "Approved", actor: ref(r.decidedBy), at: r.decidedAt });
    list.push({ id: `lvh_${r.id}_asked`, action: "requested", summary: `Asked for ${leaveDaysLabel(r.halfDays)}, ${span(r.startOn, r.endOn)}`, actor: ref(r.userId), at: r.createdAt });
    history.set(r.id, list);
  }
  return {
    types: LEAVE_TYPE_FIXTURES.map((t) => ({ ...t, retired: false })),
    holidays: HOLIDAY_FIXTURES.map((h) => ({ id: h.id, day: h.day, name: h.name, entityId: h.entityScope })),
    requests,
    history,
    adjustments: [],
    eligibility: new Set(),
  };
}

let current: LeaveState | null = null;
export const state = (): LeaveState => (current ??= createLeaveState());
export function resetMockLeave(): void {
  current = null;
}

export const span = (start: string, end: string): string => (start === end ? formatShortDayKey(start) : `${formatShortDayKey(start)} to ${formatShortDayKey(end)}`);
export const forbidden = (message: string): never => {
  throw new ApiError("forbidden", message, 403);
};
export const isSuperadmin = (): boolean => viewer().level === "superadmin";
export const typeOf = (id: string): LeaveType | undefined => state().types.find((t) => t.id === id);
const person = (id: string) => people.find((p) => p.id === id);
const entitiesOf = (id: string): EntityId[] => person(id)?.entityIds ?? [];

/** Days that are holidays for a person's entities, between two days. */
export function holidayDays(userId: string): Set<string> {
  const mine = entitiesOf(userId);
  return new Set(state().holidays.filter((h) => h.entityId === null || mine.includes(h.entityId)).map((h) => h.day));
}

/** Half days of a request inside one leave year. */
export function halfDaysIn(r: RequestRow, year: number): number {
  return halfDaysInYear(r, year, r.userId);
}

function halfDaysInYear(r: RequestRow, year: number, userId: string): number {
  if (leaveYearOf(r.startOn) === year && leaveYearOf(r.endOn) === year) return r.halfDays;
  return leaveHalfDaysByYear({ start: r.startOn, end: r.endOn, part: r.part, holidays: holidayDays(userId), countMode: typeOf(r.typeId)?.counts })[String(year)] ?? 0;
}

export function balancesFor(userId: string, year: number, all = false): LeaveBalance[] {
  const s = state();
  return s.types
    .filter((t) => !t.retired && (all || !t.needsEligibility || s.eligibility.has(`${userId}:${t.id}`)))
    .map((type) => {
      const mine = s.requests.filter((r) => r.userId === userId && r.typeId === type.id && (r.status === "pending" || r.status === "approved") && leaveYearOf(r.startOn) <= year && leaveYearOf(r.endOn) >= year);
      const sum = (status: LeaveStatus) => mine.filter((r) => r.status === status).reduce((n, r) => n + halfDaysInYear(r, year, userId), 0);
      const adjustment = s.adjustments.filter((a) => a.userId === userId && a.type.id === type.id && a.year === year).reduce((n, a) => n + a.halfDays, 0);
      const used = sum("approved");
      return { type, year, yearlyHalfDays: type.yearlyHalfDays, adjustmentHalfDays: adjustment, usedHalfDays: used, pendingHalfDays: sum("pending"), leftHalfDays: type.yearlyHalfDays === null ? null : type.yearlyHalfDays + adjustment - used };
    });
}

export interface Evaluation {
  halfDays: number;
  left: number | null;
  after: number | null;
  overlap: { id: string; startOn: string; endOn: string; status: "pending" | "approved" } | null;
  problem: string | null;
  field: string | null;
}

const fail = (problem: string, field: string, halfDays = 0): Evaluation => ({ halfDays, left: null, after: null, overlap: null, problem, field });

export function evaluate(userId: string, range: { typeId: string; start: string; end: string; part: LeavePart }, options: { ignoreId?: string; allowPast?: boolean } = {}): Evaluation {
  const s = state();
  const type = typeOf(range.typeId);
  if (!type || type.retired) return fail("Pick a leave type from the list.", "typeId");
  if (type.needsEligibility && !s.eligibility.has(`${userId}:${type.id}`)) return fail(`${type.name} leave is not turned on for you. Ask a Superadmin.`, "typeId");
  if (!options.allowPast && range.start < MOCK_TODAY) return fail("Leave can be asked for from today on. Ask a Superadmin to record leave you already took.", "start");
  const count = { start: range.start, end: range.end, part: range.part, holidays: holidayDays(userId), countMode: type.counts };
  const halfDays = countLeaveHalfDays(count);
  if (halfDays === 0) return fail("These days are all weekend or holidays, so no leave is needed. Pick working days from Sunday to Thursday.", "start");
  const clash = s.requests.find((r) => r.userId === userId && r.id !== options.ignoreId && (r.status === "pending" || r.status === "approved") && r.startOn <= range.end && r.endOn >= range.start);
  if (clash) {
    return { ...fail(`You already have leave on these days (${span(clash.startOn, clash.endOn)}).`, "start", halfDays), overlap: { id: clash.id, startOn: clash.startOn, endOn: clash.endOn, status: clash.status as "pending" | "approved" } };
  }
  if (type.yearlyHalfDays === null) return { halfDays, left: null, after: null, overlap: null, problem: null, field: null };
  const byYear = Object.entries(leaveHalfDaysByYear(count));
  const have = byYear.map(([year]) => balancesFor(userId, Number(year), true).find((b) => b.type.id === type.id)?.leftHalfDays ?? 0);
  const left = have[0] ?? 0;
  const after = left - (byYear[0]?.[1] ?? 0);
  const over = byYear.findIndex(([, asked], i) => asked > (have[i] ?? 0));
  const problem = over >= 0 ? overBalanceMessage(type.name, have[over] ?? 0, byYear[over]?.[1] ?? 0) : null;
  return { halfDays, left, after, overlap: null, problem, field: over >= 0 ? "end" : null };
}

export function addHistory(row: RequestRow, action: LeaveHistoryEntry["action"], summary: string): void {
  const list = state().history.get(row.id) ?? [];
  list.unshift({ id: newId("lvh"), action, summary, actor: ref(viewer().id), at: nowIso() });
  state().history.set(row.id, list);
}

export const historyOf = (row: RequestRow): LeaveHistoryEntry[] => state().history.get(row.id) ?? [];

export function liveRow(id: string): RequestRow {
  return state().requests.find((r) => r.id === id) ?? notFound("That leave request");
}

export function toRequest(r: RequestRow): LeaveRequest {
  const v = viewer();
  const type = typeOf(r.typeId);
  const mine = r.userId === v.id;
  return {
    id: r.id,
    person: ref(r.userId),
    type: { id: r.typeId, name: type?.name ?? "Leave", code: type?.code ?? "leave" },
    startOn: r.startOn,
    endOn: r.endOn,
    part: r.part,
    halfDays: r.halfDays,
    reason: r.reason,
    attachment: r.attachment,
    cover: r.coverUserId ? ref(r.coverUserId) : null,
    status: r.status,
    decidedBy: r.decidedBy ? ref(r.decidedBy) : null,
    decidedAt: r.decidedAt,
    decisionNote: r.decisionNote,
    recordedBy: r.recordedBy ? ref(r.recordedBy) : null,
    selfApproved: r.selfApproved,
    createdAt: r.createdAt,
    canWithdraw: mine && r.status === "pending",
    canCancel: r.status === "approved" && (v.level === "superadmin" || (mine && MOCK_TODAY < r.startOn)),
  };
}

/** Who is off, as the viewer may see it: Superadmins and the person get type and reason, others "On leave". */
export function calendarEntries(from: string, to: string, entity: EntityId | "all" = "all"): LeaveCalendarEntry[] {
  const v = viewer();
  const superadmin = v.level === "superadmin";
  return state()
    .requests.filter((r) => (r.status === "approved" || (superadmin && r.status === "pending")) && r.startOn <= to && r.endOn >= from)
    .filter((r) => person(r.userId)?.status === "active" && (entity === "all" || entitiesOf(r.userId).includes(entity)))
    .sort((a, b) => a.startOn.localeCompare(b.startOn))
    .map((r) => {
      const full = superadmin || r.userId === v.id;
      const type = typeOf(r.typeId);
      return {
        id: r.id,
        person: ref(r.userId),
        entityIds: entitiesOf(r.userId),
        startOn: r.startOn,
        endOn: r.endOn,
        part: r.part,
        halfDays: r.halfDays,
        status: r.status as "approved" | "pending",
        redacted: !full,
        ...(full ? { type: { id: r.typeId, name: type?.name ?? "Leave", code: type?.code ?? "leave" }, reason: r.reason } : {}),
      };
    });
}

export function checkRefs(subjectId: string, input: { coverUserId?: string | null; attachmentFileId?: string | null }): LeaveAttachment | null {
  if (input.coverUserId) {
    if (input.coverUserId === subjectId) invalid("Pick someone else to cover.", { coverUserId: "self" });
    if (!people.some((p) => p.id === input.coverUserId && p.status === "active")) invalid("Pick the cover person from the people list.", { coverUserId: "not_found" });
  }
  if (!input.attachmentFileId) return null;
  const meta = attachmentMeta.get(input.attachmentFileId);
  if (!meta) invalid("The attachment did not upload. Attach the file again.", { attachmentFileId: "not_found" });
  return meta;
}

/** Files uploaded through uploadAttachment, by file id. */
export const attachmentMeta = new Map<string, LeaveAttachment>();

export function describeLeave(typeName: string, r: Pick<RequestRow, "halfDays" | "startOn" | "endOn">): string {
  return `${leaveDaysLabel(r.halfDays)} of ${typeName.toLowerCase()} leave, ${span(r.startOn, r.endOn)}`;
}

export function activeSuperadminIds(): string[] {
  return people.filter((p) => p.level === "superadmin" && p.status === "active").map((p) => p.id);
}

export function requestRow(userId: string, input: LeaveRequestInput, ev: ReturnType<typeof evaluate>, status: "pending" | "approved"): RequestRow {
  const attachment = checkRefs(userId, input);
  const v = viewer();
  return {
    id: newId("lvr"),
    userId,
    typeId: input.typeId,
    startOn: input.start,
    endOn: input.end,
    part: input.part ?? "full",
    halfDays: ev.halfDays,
    reason: input.reason.trim(),
    attachment,
    coverUserId: input.coverUserId ?? null,
    status,
    decidedBy: status === "approved" ? v.id : null,
    decidedAt: status === "approved" ? nowIso() : null,
    decisionNote: null,
    recordedBy: null,
    selfApproved: false,
    createdAt: nowIso(),
  };
}

/** The input checks the API's Zod schemas make. */
export function checkRequestInput(input: LeaveRequestInput): void {
  const reason = input.reason?.trim() ?? "";
  if (reason.length < 3) invalid("Say why in at least 3 characters.", { reason: "min" });
  if (reason.length > 500) invalid("Keep the reason under 500 characters.", { reason: "max" });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.start) || !/^\d{4}-\d{2}-\d{2}$/.test(input.end)) invalid("Use a date like 2026-11-20.", { start: "format" });
  if (input.end < input.start) invalid("The last day must be on or after the first day.", { end: "order" });
  if (input.part && input.part !== "full" && input.start !== input.end) invalid("Morning and Afternoon are for a single day. Pick Full day.", { part: "range" });
}

export function problemOf(ev: ReturnType<typeof evaluate>): void {
  if (ev.problem) invalid(ev.problem, { [ev.field ?? "start"]: "invalid" });
}

