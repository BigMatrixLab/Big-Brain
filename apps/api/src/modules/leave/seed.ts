import { schema } from "@big-brain/db";
import { HOLIDAY_FIXTURES, LEAVE_REQUEST_FIXTURES, LEAVE_TYPE_FIXTURES } from "@big-brain/api-client/modules/leave-fixtures";
import { seedRows, type ModuleSeed } from "../../seed/types";

/** Demo leave data, the same as the api-client mock's (leave-fixtures): five types, sample holidays, four requests. */
export const seed: ModuleSeed = async () => {
  const at = Date.parse("2026-01-01T04:00:00Z");
  const requests = LEAVE_REQUEST_FIXTURES;
  return [
    seedRows(
      schema.leaveTypes,
      LEAVE_TYPE_FIXTURES.map((t) => ({ ...t, retiredAt: null, createdAt: at, updatedAt: at, createdBy: "usr_tanvir" })),
    ),
    seedRows(
      schema.holidays,
      HOLIDAY_FIXTURES.map((h) => ({ ...h, createdAt: at, updatedAt: at, createdBy: "usr_tanvir" })),
    ),
    seedRows(
      schema.leaveRequests,
      requests.map((r) => ({
        id: r.id,
        userId: r.userId,
        typeId: r.typeId,
        startOn: r.startOn,
        endOn: r.endOn,
        part: r.part,
        halfDays: r.halfDays,
        reason: r.reason,
        status: r.status,
        decidedBy: r.decidedBy,
        decidedAt: r.decidedAt ? Date.parse(r.decidedAt) : null,
        decisionNote: r.decisionNote,
        createdAt: Date.parse(r.createdAt),
        updatedAt: Date.parse(r.decidedAt ?? r.createdAt),
        createdBy: r.userId,
      })),
    ),
    seedRows(
      schema.leaveRequestHistory,
      requests.flatMap((r) => [
        { id: `lvh_${r.id}_asked`, requestId: r.id, action: "requested" as const, oldValue: null, newValue: { status: "pending", halfDays: r.halfDays }, changedBy: r.userId, changedAt: Date.parse(r.createdAt) },
        ...(r.decidedBy && r.decidedAt
          ? [{ id: `lvh_${r.id}_decided`, requestId: r.id, action: r.status === "declined" ? ("declined" as const) : ("approved" as const), oldValue: { status: "pending" }, newValue: { status: r.status, note: r.decisionNote }, changedBy: r.decidedBy, changedAt: Date.parse(r.decidedAt) }]
          : []),
      ]),
    ),
  ];
};
