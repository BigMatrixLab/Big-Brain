import { schema, type Db } from "@big-brain/db";
import {
  addDayKeys,
  countLeaveHalfDays,
  eachDayKey,
  formatShortDayKey,
  isWorkingDay,
  leaveHalfDaysByYear,
  leaveYearOf,
  overBalanceMessage,
  weekWorkingDays,
  type LeaveCountMode,
} from "@big-brain/shared";
import type { LeaveBalance, LeavePart, LeaveType, ProjectLeaveBlock } from "@big-brain/types";
import { and, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { isSuperadmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { todayDhaka } from "../finance/rules";

/*
 * Leave rules (docs/01-product/leave-plan.md) and the one function other modules may call:
 * fullyOnLeaveWeeks(), used by the Log Book. Balances are computed here, never stored:
 * yearly days + adjustments - approved days, with pending days shown apart.
 */

export type TypeRow = typeof schema.leaveTypes.$inferSelect;
export type RequestRow = typeof schema.leaveRequests.$inferSelect;

export const todayKey = (): string => todayDhaka();

export function toType(row: TypeRow): LeaveType {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    yearlyHalfDays: row.yearlyHalfDays,
    counts: row.counts,
    needsEligibility: row.needsEligibility,
    requiresNoteOverDays: row.requiresNoteOverDays,
    position: row.position,
    retired: row.retiredAt !== null,
  };
}

export async function loadTypes(db: Db): Promise<TypeRow[]> {
  return db.select().from(schema.leaveTypes).orderBy(schema.leaveTypes.position, schema.leaveTypes.name).all();
}

/** The entities each person belongs to (1 query). */
export async function entitiesOf(db: Db, userIds: readonly string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (userIds.length === 0) return out;
  const rows = await db.select().from(schema.userEntities).where(inArray(schema.userEntities.userId, [...userIds])).all();
  for (const r of rows) out.set(r.userId, [...(out.get(r.userId) ?? []), r.entityId]);
  return out;
}

/** Holiday rows between two days (1 query). */
export async function loadHolidayRows(db: Db, from: string, to: string) {
  return db
    .select()
    .from(schema.holidays)
    .where(and(isNull(schema.holidays.deletedAt), gte(schema.holidays.day, from), lte(schema.holidays.day, to)))
    .orderBy(schema.holidays.day)
    .all();
}

/** Days that are holidays for people in these entities. A holiday with no entity applies to everyone. */
export function holidayDaysFor(rows: readonly { day: string; entityScope: string | null }[], entityIds: readonly string[]): Set<string> {
  return new Set(rows.filter((r) => r.entityScope === null || entityIds.includes(r.entityScope)).map((r) => r.day));
}

/** Half days of a request that fall in `year`. Whole requests inside one year use the saved count. */
export function halfDaysInYear(row: Pick<RequestRow, "startOn" | "endOn" | "part" | "halfDays">, year: number, holidays: ReadonlySet<string>, countMode: LeaveCountMode): number {
  if (leaveYearOf(row.startOn) === year && leaveYearOf(row.endOn) === year) return row.halfDays;
  return leaveHalfDaysByYear({ start: row.startOn, end: row.endOn, part: row.part, holidays, countMode })[String(year)] ?? 0;
}

/**
 * A person's balances for a leave year (5 queries, 6 when a request crosses a year end).
 * Retired types are left out; types that need eligibility show only for eligible people unless `all`.
 */
export async function balancesFor(db: Db, userId: string, year: number, options: { all?: boolean } = {}): Promise<LeaveBalance[]> {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const [types, eligible, adjustments, requests, entities] = await Promise.all([
    loadTypes(db),
    db.select().from(schema.leaveEligibility).where(eq(schema.leaveEligibility.userId, userId)).all(),
    db.select().from(schema.leaveAdjustments).where(and(eq(schema.leaveAdjustments.userId, userId), eq(schema.leaveAdjustments.year, year))).all(),
    db
      .select()
      .from(schema.leaveRequests)
      .where(
        and(
          eq(schema.leaveRequests.userId, userId),
          inArray(schema.leaveRequests.status, ["pending", "approved"]),
          isNull(schema.leaveRequests.deletedAt),
          lte(schema.leaveRequests.startOn, last),
          gte(schema.leaveRequests.endOn, first),
        ),
      )
      .all(),
    entitiesOf(db, [userId]),
  ]);
  const crossing = requests.some((r) => leaveYearOf(r.startOn) !== leaveYearOf(r.endOn));
  const holidays = crossing ? holidayDaysFor(await loadHolidayRows(db, first, last), entities.get(userId) ?? []) : new Set<string>();
  const eligibleIds = new Set(eligible.map((e) => e.typeId));
  return types
    .filter((t) => t.retiredAt === null && (options.all || !t.needsEligibility || eligibleIds.has(t.id)))
    .map((t) => {
      const mine = requests.filter((r) => r.typeId === t.id);
      const sum = (status: string) => mine.filter((r) => r.status === status).reduce((n, r) => n + halfDaysInYear(r, year, holidays, t.counts), 0);
      const adjustment = adjustments.filter((a) => a.typeId === t.id).reduce((n, a) => n + a.halfDays, 0);
      const used = sum("approved");
      return {
        type: toType(t),
        year,
        yearlyHalfDays: t.yearlyHalfDays,
        adjustmentHalfDays: adjustment,
        usedHalfDays: used,
        pendingHalfDays: sum("pending"),
        leftHalfDays: t.yearlyHalfDays === null ? null : t.yearlyHalfDays + adjustment - used,
      };
    });
}

export interface RequestRange {
  typeId: string;
  start: string;
  end: string;
  part: LeavePart;
}

export interface Evaluation {
  type: TypeRow | null;
  halfDays: number;
  /** Left now (in the first year the request touches); null for a type with no limit. */
  left: number | null;
  after: number | null;
  overlap: { id: string; startOn: string; endOn: string; status: "pending" | "approved" } | null;
  problem: string | null;
  /** The input field a problem belongs to, for the error details. */
  field: "typeId" | "start" | "end" | "part" | null;
}

const NONE: Evaluation = { type: null, halfDays: 0, left: null, after: null, overlap: null, problem: null, field: null };

/** "Mon 23 Nov" or "Mon 23 Nov to Tue 24 Nov". */
export const leaveSpan = (start: string, end: string): string => (start === end ? formatShortDayKey(start) : `${formatShortDayKey(start)} to ${formatShortDayKey(end)}`);

/**
 * Checks a request against the rules: the type, the days it uses, overlap and balance. Used by the
 * preview, by asking, and by recording. `ignoreId` skips a request being decided; `allowPast` is for
 * recording leave already taken.
 */
export async function evaluateRequest(db: Db, userId: string, range: RequestRange, options: { ignoreId?: string; allowPast?: boolean } = {}): Promise<Evaluation> {
  const type = await db.select().from(schema.leaveTypes).where(eq(schema.leaveTypes.id, range.typeId)).get();
  if (!type || type.retiredAt !== null) return { ...NONE, problem: "Pick a leave type from the list.", field: "typeId" };
  if (type.needsEligibility) {
    const ok = await db
      .select()
      .from(schema.leaveEligibility)
      .where(and(eq(schema.leaveEligibility.userId, userId), eq(schema.leaveEligibility.typeId, type.id)))
      .get();
    if (!ok) return { ...NONE, type, problem: `${type.name} leave is not turned on for you. Ask a Superadmin.`, field: "typeId" };
  }
  if (!options.allowPast && range.start < todayKey()) {
    return { ...NONE, type, problem: "Leave can be asked for from today on. Ask a Superadmin to record leave you already took.", field: "start" };
  }
  const entities = await entitiesOf(db, [userId]);
  const holidays = holidayDaysFor(await loadHolidayRows(db, range.start, range.end), entities.get(userId) ?? []);
  const count = { start: range.start, end: range.end, part: range.part, holidays, countMode: type.counts };
  const halfDays = countLeaveHalfDays(count);
  if (halfDays === 0) {
    return { ...NONE, type, problem: "These days are all weekend or holidays, so no leave is needed. Pick working days from Sunday to Thursday.", field: "start" };
  }
  const clashes = await db
    .select()
    .from(schema.leaveRequests)
    .where(
      and(
        eq(schema.leaveRequests.userId, userId),
        inArray(schema.leaveRequests.status, ["pending", "approved"]),
        isNull(schema.leaveRequests.deletedAt),
        lte(schema.leaveRequests.startOn, range.end),
        gte(schema.leaveRequests.endOn, range.start),
        options.ignoreId ? ne(schema.leaveRequests.id, options.ignoreId) : undefined,
      ),
    )
    .limit(1)
    .all();
  const clash = clashes[0];
  if (clash) {
    const overlap = { id: clash.id, startOn: clash.startOn, endOn: clash.endOn, status: clash.status as "pending" | "approved" };
    return { type, halfDays, left: null, after: null, overlap, problem: `You already have leave on these days (${leaveSpan(clash.startOn, clash.endOn)}).`, field: "start" };
  }
  if (type.yearlyHalfDays === null) return { ...NONE, type, halfDays };
  const byYear = Object.entries(leaveHalfDaysByYear(count));
  const balances = await Promise.all(byYear.map(([year]) => balancesFor(db, userId, Number(year), { all: true })));
  const have = balances.map((list) => list.find((b) => b.type.id === type.id)?.leftHalfDays ?? 0);
  const left = have[0] ?? 0;
  const after = left - (byYear[0]?.[1] ?? 0);
  const over = byYear.findIndex(([, asked], i) => asked > (have[i] ?? 0));
  if (over >= 0) return { ...NONE, type, halfDays, left, after, problem: overBalanceMessage(type.name, have[over] ?? 0, byYear[over]?.[1] ?? 0), field: "end" };
  return { ...NONE, type, halfDays, left, after };
}

/**
 * Week ids (Sunday day keys) in which each person's Sunday to Thursday days are all approved
 * full-day leave or company holidays, as "userId:weekId" keys. The Log Book calls this to not
 * mark such weeks late or missing and to skip their reminder. (3 queries)
 */
export async function fullyOnLeaveWeeks(db: Db, userIds: readonly string[], weekIds: readonly string[]): Promise<Set<string>> {
  const out = new Set<string>();
  if (userIds.length === 0 || weekIds.length === 0) return out;
  const sorted = [...weekIds].sort();
  const from = sorted[0] as string;
  const to = addDayKeys(sorted[sorted.length - 1] as string, 4);
  const [requests, holidayRows, entities] = await Promise.all([
    db
      .select({ userId: schema.leaveRequests.userId, startOn: schema.leaveRequests.startOn, endOn: schema.leaveRequests.endOn })
      .from(schema.leaveRequests)
      .where(
        and(
          inArray(schema.leaveRequests.userId, [...userIds]),
          eq(schema.leaveRequests.status, "approved"),
          eq(schema.leaveRequests.part, "full"),
          isNull(schema.leaveRequests.deletedAt),
          lte(schema.leaveRequests.startOn, to),
          gte(schema.leaveRequests.endOn, from),
        ),
      )
      .all(),
    loadHolidayRows(db, from, to),
    entitiesOf(db, userIds),
  ]);
  for (const userId of userIds) {
    const mine = requests.filter((r) => r.userId === userId);
    const holidays = holidayDaysFor(holidayRows, entities.get(userId) ?? []);
    for (const weekId of weekIds) {
      const covered = weekWorkingDays(weekId).every((day) => holidays.has(day) || mine.some((r) => r.startOn <= day && day <= r.endOn));
      if (covered) out.add(`${userId}:${weekId}`);
    }
  }
  return out;
}

export interface PersonLeave {
  /** Overlapping leave, earliest first, as the viewer may see it (same redaction as the leave calendar). */
  blocks: ProjectLeaveBlock[];
  /** Working days (Sunday to Thursday, not holidays) in the range with approved leave. */
  days: string[];
}

/**
 * Leave of some people between two days, for the project hub. Redaction matches the leave calendar:
 * Superadmins (and the person) see type and reason, everyone else "On leave" only; pending requests
 * show to Superadmins only. Every id in `userIds` gets an entry. (4 queries)
 */
export async function leaveForPeople(db: Db, viewer: Pick<Viewer, "id" | "level">, userIds: readonly string[], from: string, to: string): Promise<Map<string, PersonLeave>> {
  const out = new Map<string, PersonLeave>(userIds.map((id) => [id, { blocks: [], days: [] }]));
  if (userIds.length === 0) return out;
  const superadmin = isSuperadmin(viewer);
  const [requests, types, holidayRows, entities] = await Promise.all([
    db
      .select()
      .from(schema.leaveRequests)
      .where(
        and(
          inArray(schema.leaveRequests.userId, [...userIds]),
          inArray(schema.leaveRequests.status, superadmin ? ["approved", "pending"] : ["approved"]),
          isNull(schema.leaveRequests.deletedAt),
          lte(schema.leaveRequests.startOn, to),
          gte(schema.leaveRequests.endOn, from),
        ),
      )
      .orderBy(schema.leaveRequests.startOn, schema.leaveRequests.id)
      .all(),
    loadTypes(db),
    loadHolidayRows(db, from, to),
    entitiesOf(db, userIds),
  ]);
  for (const r of requests) {
    const mine = out.get(r.userId);
    if (!mine) continue;
    const full = superadmin || r.userId === viewer.id;
    const type = types.find((t) => t.id === r.typeId);
    mine.blocks.push({
      id: r.id,
      startOn: r.startOn,
      endOn: r.endOn,
      part: r.part,
      halfDays: r.halfDays,
      status: r.status as "approved" | "pending",
      redacted: !full,
      ...(full ? { type: { id: r.typeId, name: type?.name ?? "Leave", code: type?.code ?? "leave" }, reason: r.reason } : {}),
    });
    if (r.status !== "approved") continue;
    const holidays = holidayDaysFor(holidayRows, entities.get(r.userId) ?? []);
    for (const day of eachDayKey(r.startOn < from ? from : r.startOn, r.endOn > to ? to : r.endOn)) {
      if (isWorkingDay(day) && !holidays.has(day) && !mine.days.includes(day)) mine.days.push(day);
    }
  }
  for (const mine of out.values()) mine.days.sort();
  return out;
}

export { historyForPerson as leaveHistoryForPerson } from "./timeline";
