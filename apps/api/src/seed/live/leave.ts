import { schema } from "@big-brain/db";
import { HOLIDAY_FIXTURES, LEAVE_TYPE_FIXTURES } from "@big-brain/api-client/modules/leave-fixtures";
import { seedRows, type ModuleSeed, type SeedContext } from "../types";
import { clock } from "./clock";

type Status = "pending" | "approved" | "declined";

interface RequestSpec {
  id: string;
  userId: string;
  typeId: "lvt_casual" | "lvt_sick" | "lvt_annual";
  /** Days from today. */
  start: number;
  end: number;
  part?: "full" | "am" | "pm";
  reason: string;
  status: Status;
  decidedBy?: string;
  note?: string;
  /** Days before today that it was asked. */
  asked: number;
}

/** Leave around today: some on leave now, pending requests to approve, a decline, and Tanvir's own. */
const REQUESTS: RequestSpec[] = [
  { id: "lvr_live_tanvir_annual", userId: "usr_tanvir", typeId: "lvt_annual", start: -61, end: -59, reason: "Family visit.", status: "approved", decidedBy: "usr_monir", asked: 75 },
  { id: "lvr_live_tanvir_casual", userId: "usr_tanvir", typeId: "lvt_casual", start: 12, end: 12, reason: "Passport appointment.", status: "pending", asked: 1 },
  { id: "lvr_live_ayesha_sick", userId: "usr_ayesha", typeId: "lvt_sick", start: -1, end: 0, reason: "Fever and a doctor's appointment.", status: "approved", decidedBy: "usr_tanvir", asked: 2 },
  { id: "lvr_live_karim_annual", userId: "usr_karim", typeId: "lvt_annual", start: -1, end: 1, reason: "Short break.", status: "approved", decidedBy: "usr_tanvir", asked: 10 },
  { id: "lvr_live_imran_casual", userId: "usr_imran", typeId: "lvt_casual", start: 2, end: 3, reason: "Moving house.", status: "pending", asked: 1 },
  { id: "lvr_live_farhan_casual", userId: "usr_farhan", typeId: "lvt_casual", start: 7, end: 7, part: "am", reason: "Bank appointment in the morning.", status: "pending", asked: 0 },
  { id: "lvr_live_sadia_annual", userId: "usr_sadia", typeId: "lvt_annual", start: 14, end: 18, reason: "Family trip to Cox's Bazar.", status: "pending", asked: 3 },
  { id: "lvr_live_nadia_annual", userId: "usr_nadia", typeId: "lvt_annual", start: 20, end: 24, reason: "Holiday with family.", status: "approved", decidedBy: "usr_tanvir", asked: 6 },
  { id: "lvr_live_misbah_sick", userId: "usr_misbah", typeId: "lvt_sick", start: -9, end: -8, reason: "Stomach flu.", status: "approved", decidedBy: "usr_tanvir", asked: 9 },
  { id: "lvr_live_rafi_casual", userId: "usr_rafi", typeId: "lvt_casual", start: 5, end: 5, reason: "Personal errand.", status: "declined", decidedBy: "usr_tanvir", note: "Sprint review for Ledger Mobile is that day. Please pick another day.", asked: 4 },
  { id: "lvr_live_tahmina_annual", userId: "usr_tahmina", typeId: "lvt_annual", start: 30, end: 34, reason: "Travel to a conference.", status: "pending", asked: 2 },
];

/** Working days (Sunday to Thursday, not a holiday) between two Dhaka days, in half days. A half-day request is one. */
function halfDays(startOn: string, endOn: string, part: "full" | "am" | "pm"): number {
  if (part !== "full") return 1;
  const holidays = new Set(HOLIDAY_FIXTURES.map((h) => h.day));
  let days = 0;
  for (let t = Date.parse(`${startOn}T00:00:00Z`); t <= Date.parse(`${endOn}T00:00:00Z`); t += 86_400_000) {
    const weekday = new Date(t).getUTCDay();
    const key = new Date(t).toISOString().slice(0, 10);
    if (weekday <= 4 && !holidays.has(key)) days += 1;
  }
  return days * 2;
}

export const leave: ModuleSeed = async (ctx: SeedContext) => {
  const { dayKey, ago, workday } = clock(ctx);
  const requests: (typeof schema.leaveRequests.$inferInsert)[] = [];
  const history: (typeof schema.leaveRequestHistory.$inferInsert)[] = [];
  // The types and holidays every request points at: the same rows a full reset creates, so a database set up
  // before Leave existed (no types, so every request read "Leave") gets them too.
  const base = Date.parse("2026-01-01T04:00:00Z");

  for (const r of REQUESTS) {
    const part = r.part ?? "full";
    // Friday and Saturday are the weekend: leave starts and ends on working days.
    const start = workday(r.start);
    const startOn = dayKey(start);
    const endOn = dayKey(Math.max(start, workday(r.end)));
    const half = halfDays(startOn, endOn, part);
    const createdAt = ago(r.asked * 24 + 3);
    const decidedAt = r.status === "pending" ? null : createdAt + 20 * 3_600_000;
    const selfApproved = r.status === "approved" && r.decidedBy === r.userId;
    requests.push({
      id: r.id,
      userId: r.userId,
      typeId: r.typeId,
      startOn,
      endOn,
      part,
      // A request that falls wholly on a weekend or holiday still counts one day, so it is never zero.
      halfDays: Math.max(half, part === "full" ? 2 : 1),
      reason: r.reason,
      status: r.status,
      decidedBy: r.decidedBy ?? null,
      decidedAt,
      decisionNote: r.note ?? null,
      selfApproved,
      createdAt,
      updatedAt: decidedAt ?? createdAt,
      createdBy: r.userId,
    });
    history.push({ id: `lvh_${r.id}_asked`, requestId: r.id, action: "requested", oldValue: null, newValue: { status: "pending", halfDays: half }, changedBy: r.userId, changedAt: createdAt });
    if (r.decidedBy && decidedAt) {
      history.push({
        id: `lvh_${r.id}_decided`,
        requestId: r.id,
        action: r.status === "declined" ? "declined" : "approved",
        oldValue: { status: "pending" },
        newValue: { status: r.status, note: r.note ?? null },
        changedBy: r.decidedBy,
        changedAt: decidedAt,
      });
    }
  }

  return [
    seedRows(
      schema.leaveTypes,
      LEAVE_TYPE_FIXTURES.map((t) => ({ ...t, retiredAt: null, createdAt: base, updatedAt: base, createdBy: "usr_tanvir" })),
    ),
    seedRows(
      schema.holidays,
      HOLIDAY_FIXTURES.map((h) => ({ ...h, createdAt: base, updatedAt: base, createdBy: "usr_tanvir" })),
    ),
    seedRows(schema.leaveRequests, requests),
    seedRows(schema.leaveRequestHistory, history),
  ];
};
