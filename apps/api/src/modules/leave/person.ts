import { schema, type Db } from "@big-brain/db";
import { leaveYearOf } from "@big-brain/shared";
import type { LeaveRequest, OffboardingRequest, PersonLeave } from "@big-brain/types";
import { and, desc, eq, gte, isNull, lte } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { auditInsert } from "../../common/audit";
import { invalid } from "../../common/errors";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { toRequests } from "./queries";
import { balancesFor, leaveSpan, loadTypes, todayKey } from "./service";
import { describeLeave, history } from "./write";

/*
 * Exported services of the leave module for the person hub (profile Leave tab, On leave tag, offboarding).
 * Superadmin or the person: callers decide who may see these.
 */

const req = schema.leaveRequests;

/** The Dhaka day the person's current approved leave ends, or null when they are not on leave today (1 query). */
export async function onLeaveUntil(db: Db, userId: string): Promise<string | null> {
  const today = todayKey();
  const row = await db
    .select({ endOn: req.endOn })
    .from(req)
    .where(and(eq(req.userId, userId), eq(req.status, "approved"), isNull(req.deletedAt), lte(req.startOn, today), gte(req.endOn, today)))
    .orderBy(desc(req.endOn))
    .limit(1)
    .get();
  return row?.endOn ?? null;
}

/** This year's balances, and the person's leave split into upcoming and past (up to 60 requests; about 5 queries). */
export async function personLeave(c: Context<AppEnv>, db: Db, viewer: Viewer, userId: string): Promise<PersonLeave> {
  const today = todayKey();
  const rows = await db.select().from(req).where(and(eq(req.userId, userId), isNull(req.deletedAt))).orderBy(desc(req.startOn)).limit(60).all();
  const [balances, requests] = await Promise.all([balancesFor(db, userId, leaveYearOf(today), { all: true }), toRequests(c, db, viewer, rows)]);
  const live = (r: LeaveRequest) => (r.status === "pending" || r.status === "approved") && r.endOn >= today;
  return {
    balances,
    upcoming: requests.filter(live).sort((a, b) => a.startOn.localeCompare(b.startOn)),
    past: requests.filter((r) => !live(r)),
  };
}

/** A person's pending leave requests, for the offboarding sheet (2 queries). */
export async function pendingLeaveRequestsOf(db: Db, userId: string): Promise<OffboardingRequest[]> {
  const rows = await db.select().from(req).where(and(eq(req.userId, userId), eq(req.status, "pending"), isNull(req.deletedAt))).orderBy(req.startOn).all();
  if (rows.length === 0) return [];
  const types = new Map((await loadTypes(db)).map((t) => [t.id, t]));
  return rows.map((r) => ({ kind: "leave" as const, id: r.id, label: describeLeave(types.get(r.typeId) ?? { name: "Leave" }, r) }));
}

export interface LeaveDecision {
  id: string;
  action: "approve" | "reject" | "cancel";
  note?: string;
}

/**
 * Batch statements that decide a person's pending leave requests during offboarding: approve, decline
 * with a note, or withdraw. History and audit rows included. The person is not notified: they are
 * leaving (2 queries). Balances are not re-checked: the account is closing.
 */
export async function decideLeaveItems(
  c: Context<AppEnv>,
  db: Db,
  input: { personId: string; personName: string; actorId: string; decisions: readonly LeaveDecision[]; now: number },
): Promise<{ items: BatchItem<"sqlite">[]; lines: string[] }> {
  if (input.decisions.length === 0) return { items: [], lines: [] };
  const pending = new Map((await db.select().from(req).where(and(eq(req.userId, input.personId), eq(req.status, "pending"), isNull(req.deletedAt))).all()).map((r) => [r.id, r]));
  const types = new Map((await loadTypes(db)).map((t) => [t.id, t]));
  const items: BatchItem<"sqlite">[] = [];
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const d of input.decisions) {
    const row = pending.get(d.id);
    if (!row) invalid("One of the leave requests is not pending any more. Reload the list.", { id: d.id });
    if (seen.has(d.id)) invalid("A request can only be listed once.", { id: d.id });
    seen.add(d.id);
    const what = describeLeave(types.get(row.typeId) ?? { name: "Leave" }, row);
    const target = { type: "leave" as const, id: row.id, label: `${input.personName}'s leave` };
    const note = d.note?.trim() || null;
    if (d.action === "approve") {
      items.push(
        db.update(req).set({ status: "approved", decidedBy: input.actorId, decidedAt: input.now, decisionNote: note, selfApproved: false, updatedAt: input.now }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
        history(db, row.id, "approved", { status: "pending" }, { status: "approved", offboarding: true }, input.actorId, input.now),
        auditInsert(db, c, { actorId: input.actorId, action: "leave.approved", target, details: `Approved ${input.personName}'s ${what} during offboarding.` }),
      );
      lines.push(`Leave ${leaveSpan(row.startOn, row.endOn)} approved`);
    } else if (d.action === "reject") {
      const reason = note ?? "Closed when the account was offboarded";
      items.push(
        db.update(req).set({ status: "declined", decidedBy: input.actorId, decidedAt: input.now, decisionNote: reason, updatedAt: input.now }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
        history(db, row.id, "declined", { status: "pending" }, { status: "declined", note: reason }, input.actorId, input.now),
        auditInsert(db, c, { actorId: input.actorId, action: "leave.declined", target, details: `Declined ${input.personName}'s ${what} during offboarding.` }),
      );
      lines.push(`Leave ${leaveSpan(row.startOn, row.endOn)} declined`);
    } else {
      items.push(
        db.update(req).set({ status: "withdrawn", decisionNote: note, updatedAt: input.now }).where(and(eq(req.id, row.id), eq(req.status, "pending"))),
        history(db, row.id, "withdrawn", { status: "pending" }, { status: "withdrawn", offboarding: true }, input.actorId, input.now),
      );
      lines.push(`Leave ${leaveSpan(row.startOn, row.endOn)} withdrawn`);
    }
  }
  return { items, lines };
}
