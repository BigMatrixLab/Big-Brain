import type {
  EntityId,
  Holiday,
  HolidayInput,
  LeaveAdjustmentInput,
  LeaveAvailability,
  LeaveAvailabilityQuery,
  LeaveCalendar,
  LeaveDecisionInput,
  LeaveEligibilityInput,
  LeaveMe,
  LeavePart,
  LeavePersonSettings,
  LeavePreview,
  LeavePreviewQuery,
  LeaveRecordInput,
  LeaveRequest,
  LeaveRequestDetail,
  LeaveRequestInput,
  LeaveRequestsQuery,
  LeaveCalendarQuery,
  LeaveType,
  LeaveTypeInput,
  LeaveTypeUpdate,
} from "@big-brain/types";
import { leaveYearOf } from "@big-brain/shared";
import { uploadFile } from "../files";
import type { Http } from "../http";
import { qs } from "../http";
import { rememberBlob } from "../mock/blobs";
import { conflict, invalid, mockList, mockRead, mockWrite, notFound, requireLevel, viewer } from "../mock/transport";
import {
  addHistory,
  attachmentMeta,
  balancesFor,
  calendarEntries,
  checkRequestInput,
  evaluate,
  forbidden,
  historyOf,
  isSuperadmin,
  liveRow,
  MOCK_TODAY,
  ONLY,
  problemOf,
  requestRow,
  state,
  toRequest,
  typeOf,
  type RequestRow,
} from "./leave-mock";
import { mockLeaveAvailability } from "./leave-availability";
import { mockLeaveDecide } from "./leave-mock-decide";
import { mockLeaveSettings } from "./leave-mock-settings";

/**
 * Leave: asking, withdrawing, cancelling, the team calendar and, for Superadmins, deciding, recording and
 * settings (types, holidays, balance adjustments, eligibility). Days are Dhaka day keys, amounts integer half days
 * (docs/01-product/leave-plan.md). The mock enforces the same rules and permissions as the API.
 */
export interface LeaveApi {
  /** The signed-in person's balances for a year (default: this year) and their own requests, newest first. */
  me(query?: { year?: number }): Promise<LeaveMe>;
  /** Who is off between two days (at most 100). Everyone but Superadmins sees "On leave" only. */
  calendar(query: LeaveCalendarQuery): Promise<LeaveCalendar>;
  /** Any signed-in user. Who among up to 50 people is on approved leave between two days (at most 62), and who is deactivated. Names and days only, the same for every viewer. */
  availability(query: LeaveAvailabilityQuery): Promise<LeaveAvailability>;
  /** The days a request would use and the balance after, for the form. A refusal comes back in `problem`. */
  preview(query: LeavePreviewQuery): Promise<LeavePreview>;
  /** Uploads a medical note or other file (PDF or image, up to 10 MB) and returns its file id for `createRequest`. */
  uploadAttachment(file: Blob, name: string): Promise<string>;
  createRequest(input: LeaveRequestInput): Promise<LeaveRequest>;
  /** The person withdraws their own pending request. */
  withdraw(id: string): Promise<LeaveRequest>;
  /** Undo a withdraw: the same request goes back to pending. Only the person, within 10 minutes, if the days are still ahead and free. */
  restore(id: string): Promise<LeaveRequest>;
  /** The person cancels approved leave before it starts; a Superadmin can cancel it any time. */
  cancel(id: string, input?: LeaveDecisionInput): Promise<LeaveRequest>;
  /** Superadmin: pending first (soonest start first), then the rest, newest first. */
  listRequests(query?: LeaveRequestsQuery): Promise<LeaveRequest[]>;
  /** A request with the person's balances, overlapping leave of others (Superadmin) and history. */
  getRequest(id: string): Promise<LeaveRequestDetail>;
  /** Superadmin. Not your own request, unless you are the only Superadmin. */
  approve(id: string, input?: LeaveDecisionInput): Promise<LeaveRequest>;
  /** Superadmin. A reason is required. */
  decline(id: string, input: LeaveDecisionInput): Promise<LeaveRequest>;
  /** Superadmin: leave taken without asking first, approved at once, for someone else. */
  record(input: LeaveRecordInput): Promise<LeaveRequest>;
  /** Types the person can ask for; Superadmins get every type, retired ones too. */
  listTypes(): Promise<LeaveType[]>;
  createType(input: LeaveTypeInput): Promise<LeaveType>;
  /** Rename, change days, or retire (never delete). */
  updateType(id: string, input: LeaveTypeUpdate): Promise<LeaveType>;
  /** Company holidays for a year (default: this year). */
  listHolidays(year?: number): Promise<Holiday[]>;
  createHoliday(input: HolidayInput): Promise<Holiday>;
  updateHoliday(id: string, input: HolidayInput): Promise<Holiday>;
  /** Removes a holiday (kept in the database as a soft delete). */
  deleteHoliday(id: string): Promise<void>;
  /** Superadmin: one person's balances, adjustments and eligibility for a year. */
  person(userId: string, year?: number): Promise<LeavePersonSettings>;
  /** Superadmin: add or take away half days of one type for a year, with a note. */
  adjust(input: LeaveAdjustmentInput): Promise<LeavePersonSettings>;
  /** Superadmin: turn a gated type (maternity) on or off for a person. */
  setEligibility(input: LeaveEligibilityInput): Promise<LeavePersonSettings>;
}

const thisYear = () => leaveYearOf(MOCK_TODAY);
/** Same window as apps/api: Undo on a withdraw is open for 10 minutes. */
const RESTORE_WINDOW_MS = 10 * 60 * 1000;
const PENDING_FIRST: Array<RequestRow["status"]> = ["pending"];

export function mockLeaveApi(): LeaveApi {
  return {
    me: (query = {}) =>
      mockList(
        () => {
          const v = viewer();
          const year = query.year ?? thisYear();
          const requests = state().requests.filter((r) => r.userId === v.id).sort((a, b) => b.startOn.localeCompare(a.startOn));
          return { year, balances: balancesFor(v.id, year), requests: requests.map(toRequest) };
        },
        () => ({ year: query.year ?? thisYear(), balances: balancesFor(viewer().id, query.year ?? thisYear()), requests: [] }),
      ),
    calendar: (query) =>
      mockList(
        () => {
          if (query.to < query.from) invalid("The end date must be on or after the start date.", { to: "order" });
          if (Date.parse(`${query.to}T00:00:00Z`) - Date.parse(`${query.from}T00:00:00Z`) > 100 * 86_400_000) invalid("Ask for 100 days or fewer at a time.", { to: "range" });
          const entity: EntityId | "all" = query.entity ?? "all";
          const holidays = state().holidays.filter((h) => h.day >= query.from && h.day <= query.to && (entity === "all" || h.entityId === null || h.entityId === entity)).sort((a, b) => a.day.localeCompare(b.day));
          return { from: query.from, to: query.to, entries: calendarEntries(query.from, query.to, entity), holidays };
        },
        () => ({ from: query.from, to: query.to, entries: [], holidays: [] }),
      ),
    preview: (query) =>
      mockRead(() => {
        const part: LeavePart = query.part ?? "full";
        const ev = evaluate(viewer().id, { typeId: query.typeId, start: query.start, end: query.end, part });
        const type = typeOf(query.typeId);
        return { halfDays: ev.halfDays, leftHalfDays: ev.left, afterHalfDays: ev.after, overBalance: type?.yearlyHalfDays != null && ev.after !== null && ev.after < 0, overlap: ev.overlap, problem: ev.problem };
      }),
    uploadAttachment: async (file, name) => {
      if (file.size > 10 * 1024 * 1024) invalid("Files here can be up to 10 MB.", { size: "Choose a file up to 10 MB." });
      const id = rememberBlob(file);
      attachmentMeta.set(id, { fileId: id, name, contentType: file.type || "application/octet-stream", sizeBytes: file.size });
      return id;
    },
    createRequest: (input) =>
      mockWrite(() => {
        checkRequestInput(input);
        const v = viewer();
        const ev = evaluate(v.id, { typeId: input.typeId, start: input.start, end: input.end, part: input.part ?? "full" });
        problemOf(ev);
        const row = requestRow(v.id, input, ev, "pending");
        state().requests.push(row);
        state().history.set(row.id, []);
        addHistory(row, "requested", `Asked for ${row.halfDays / 2} day(s)`);
        return toRequest(row);
      }),
    withdraw: (id) =>
      mockWrite(() => {
        const row = liveRow(id);
        if (row.userId !== viewer().id) notFound("That leave request");
        if (row.status !== "pending") conflict("Only a pending request can be withdrawn. Cancel it instead if it was approved.");
        row.status = "withdrawn";
        addHistory(row, "withdrawn", "Withdrawn");
        return toRequest(row);
      }),
    restore: (id) =>
      mockWrite(() => {
        const v = viewer();
        const row = liveRow(id);
        if (row.userId !== v.id) notFound("That leave request");
        if (row.status !== "withdrawn") conflict("Only a request you just withdrew can be brought back. Ask for the leave again.");
        const last = historyOf(row)[0];
        if (last?.action !== "withdrawn" || last.actor.id !== v.id) conflict("This request was not withdrawn by you while pending, so it cannot be brought back. Ask for the leave again.");
        if (Date.now() - Date.parse(last.at) > RESTORE_WINDOW_MS) conflict("Undo is only open for 10 minutes after withdrawing. Ask for the leave again.");
        const ev = evaluate(v.id, { typeId: row.typeId, start: row.startOn, end: row.endOn, part: row.part }, { ignoreId: row.id });
        if (ev.problem) {
          if (!ev.overlap && row.startOn < MOCK_TODAY) conflict("These days have already started, so the request cannot come back. Ask for the leave again with new dates.");
          conflict(`${ev.problem} Change the dates or ask for the leave again.`);
        }
        row.status = "pending";
        row.halfDays = ev.halfDays;
        addHistory(row, "restored", "Brought back after withdrawing");
        return toRequest(row);
      }),
    cancel: (id, input = {}) =>
      mockWrite(() => {
        const v = viewer();
        const row = liveRow(id);
        if (row.userId !== v.id && !isSuperadmin()) notFound("That leave request");
        if (row.status !== "approved") conflict("Only approved leave can be cancelled. Withdraw a pending request instead.");
        if (row.userId === v.id && MOCK_TODAY >= row.startOn && !isSuperadmin()) forbidden("This leave has started, so only a Superadmin can cancel it.");
        row.status = "cancelled";
        row.decisionNote = input.note?.trim() || null;
        addHistory(row, "cancelled", row.decisionNote ? `Cancelled: ${row.decisionNote}` : "Cancelled");
        return toRequest(row);
      }),
    listRequests: (query = {}) =>
      mockList(
        () => {
          requireLevel("superadmin", ONLY);
          const all = state().requests;
          const pending = all.filter((r) => r.status === "pending").sort((a, b) => a.startOn.localeCompare(b.startOn));
          const rest = all
            .filter((r) => !PENDING_FIRST.includes(r.status) && (!query.status || query.status === "decided" || r.status === query.status))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
          const picked = query.status === "pending" ? pending : query.status && query.status !== "decided" ? rest : [...pending, ...rest];
          return picked.map(toRequest);
        },
        () => {
          requireLevel("superadmin", ONLY);
          return [];
        },
      ),
    getRequest: (id) =>
      mockRead(() => {
        const row = liveRow(id);
        const superadmin = isSuperadmin();
        if (row.userId !== viewer().id && !superadmin) notFound("That leave request");
        const overlapping = superadmin ? calendarEntries(row.startOn, row.endOn).filter((e) => e.id !== row.id) : [];
        return { request: toRequest(row), balances: balancesFor(row.userId, leaveYearOf(row.startOn), superadmin), overlapping, history: historyOf(row) };
      }),
    ...mockLeaveAvailability(),
    ...mockLeaveDecide(),
    ...mockLeaveSettings(),
  };
}

// ---------- HTTP ----------

const enc = encodeURIComponent;

export function httpLeaveApi(http: Http): LeaveApi {
  return {
    me: (query = {}) => http.get(`/v1/leave/me${qs({ year: query.year })}`),
    calendar: (query) => http.get(`/v1/leave/calendar${qs({ from: query.from, to: query.to, entity: query.entity })}`),
    availability: (query) => http.get(`/v1/leave/availability${qs({ userIds: query.userIds.join(","), from: query.from, to: query.to })}`),
    preview: (query) => http.get(`/v1/leave/preview${qs({ typeId: query.typeId, start: query.start, end: query.end, part: query.part })}`),
    uploadAttachment: (file, name) => uploadFile(http, file, { name, ownerModule: "leave" }),
    createRequest: (input) => http.post("/v1/leave/requests", input),
    withdraw: (id) => http.post(`/v1/leave/requests/${enc(id)}/withdraw`),
    restore: (id) => http.post(`/v1/leave/requests/${enc(id)}/restore`),
    cancel: (id, input = {}) => http.post(`/v1/leave/requests/${enc(id)}/cancel`, input),
    listRequests: (query = {}) => http.get(`/v1/leave/requests${qs({ status: query.status })}`),
    getRequest: (id) => http.get(`/v1/leave/requests/${enc(id)}`),
    approve: (id, input = {}) => http.post(`/v1/leave/requests/${enc(id)}/approve`, input),
    decline: (id, input) => http.post(`/v1/leave/requests/${enc(id)}/decline`, input),
    record: (input) => http.post("/v1/leave/records", input),
    listTypes: () => http.get("/v1/leave/types"),
    createType: (input) => http.post("/v1/leave/types", input),
    updateType: (id, input) => http.patch(`/v1/leave/types/${enc(id)}`, input),
    listHolidays: (year) => http.get(`/v1/leave/holidays${qs({ year })}`),
    createHoliday: (input) => http.post("/v1/leave/holidays", input),
    updateHoliday: (id, input) => http.patch(`/v1/leave/holidays/${enc(id)}`, input),
    deleteHoliday: (id) => http.delete(`/v1/leave/holidays/${enc(id)}`),
    person: (userId, year) => http.get(`/v1/leave/people/${enc(userId)}${qs({ year })}`),
    adjust: (input) => http.post("/v1/leave/adjustments", input),
    setEligibility: (input) => http.put("/v1/leave/eligibility", input),
  };
}
