import { leaveDaysLabel, leaveYearOf } from "@big-brain/shared";
import { conflict, invalid, mockWrite, requireLevel, viewer } from "../mock/transport";
import { people } from "../mock/fixtures";
import {
  activeSuperadminIds,
  addHistory,
  balancesFor,
  checkRequestInput,
  describeLeave,
  evaluate,
  forbidden,
  liveRow,
  ONLY,
  problemOf,
  requestRow,
  state,
  toRequest,
  typeOf,
  halfDaysIn,
  type RequestRow,
} from "./leave-mock";
import type { LeaveApi } from "./leave";

/** Superadmin decisions in the mock: approve, decline, record. Same rules as apps/api/src/modules/leave/routes-decide.ts. */
export function mockLeaveDecide(): Pick<LeaveApi, "approve" | "decline" | "record"> {
  const pending = (id: string): RequestRow => {
    const row = liveRow(id);
    if (row.status !== "pending") conflict(`This request was already ${row.status}. Reload to see the latest.`);
    return row;
  };
  return {
    approve: (id, input = {}) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        const v = viewer();
        const row = pending(id);
        const own = row.userId === v.id;
        if (own && activeSuperadminIds().some((other) => other !== v.id)) forbidden("You cannot approve your own request. Another Superadmin has to.");
        // The balance may have changed since it was asked: check again, year by year.
        const type = typeOf(row.typeId);
        if (type && type.yearlyHalfDays !== null) {
          for (let year = leaveYearOf(row.startOn); year <= leaveYearOf(row.endOn); year++) {
            const asked = halfDaysIn(row, year);
            const left = balancesFor(row.userId, year, true).find((b) => b.type.id === type.id)?.leftHalfDays ?? 0;
            if (asked > left) {
              const who = own ? "You have" : `${people.find((p) => p.id === row.userId)?.name ?? "They"} has`;
              conflict(`${who} ${leaveDaysLabel(Math.max(0, left))} of ${type.name.toLowerCase()} leave left and this asks for ${leaveDaysLabel(asked)}. Add days under Settings first.`);
            }
          }
        }
        row.status = "approved";
        row.decidedBy = v.id;
        row.decidedAt = new Date().toISOString();
        row.decisionNote = input.note?.trim() || null;
        row.selfApproved = own;
        addHistory(row, "approved", "Approved");
        return toRequest(row);
      }),
    decline: (id, input) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        const row = pending(id);
        const note = input.note?.trim() ?? "";
        if (note.length < 3) invalid("Say why in at least 3 characters.", { note: "min" });
        if (note.length > 300) invalid("Keep the reason under 300 characters.", { note: "max" });
        if (row.userId === viewer().id) forbidden("You cannot decline your own request. Withdraw it instead.");
        row.status = "declined";
        row.decidedBy = viewer().id;
        row.decidedAt = new Date().toISOString();
        row.decisionNote = note;
        addHistory(row, "declined", `Declined: ${note}`);
        return toRequest(row);
      }),
    record: (input) =>
      mockWrite(() => {
        requireLevel("superadmin", ONLY);
        const v = viewer();
        checkRequestInput(input);
        if (input.userId === v.id) invalid("Ask for your own leave and have another Superadmin approve it.", { userId: "self" });
        if (!people.some((p) => p.id === input.userId && p.status === "active")) invalid("Pick the person from the people list.", { userId: "not_found" });
        const ev = evaluate(input.userId, { typeId: input.typeId, start: input.start, end: input.end, part: input.part ?? "full" }, { allowPast: true });
        problemOf(ev);
        const row = requestRow(input.userId, input, ev, "approved");
        row.recordedBy = v.id;
        state().requests.push(row);
        state().history.set(row.id, []);
        addHistory(row, "recorded", `Recorded as approved leave, ${describeLeave(typeOf(row.typeId)?.name ?? "Leave", row)}`);
        return toRequest(row);
      }),
  };
}
