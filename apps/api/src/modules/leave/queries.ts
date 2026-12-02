import { schema, type Db } from "@big-brain/db";
import { leaveDaysLabel } from "@big-brain/shared";
import type { EntityId, Holiday, LeaveCalendar, LeaveCalendarEntry, LeaveHistoryEntry, LeaveRequest } from "@big-brain/types";
import { and, desc, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import type { Context } from "hono";
import { apiOrigin, loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { isSuperadmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { entitiesOf, leaveSpan, loadHolidayRows, loadTypes, todayKey, type RequestRow } from "./service";

// Reads that turn leave rows into API shapes. Who may see what is decided here and in the routes.

const iso = (ms: number | null): string | null => (ms === null ? null : new Date(ms).toISOString());

/** Live (not soft-deleted) request by id. */
export async function liveRequest(db: Db, id: string): Promise<RequestRow | undefined> {
  return db.select().from(schema.leaveRequests).where(and(eq(schema.leaveRequests.id, id), isNull(schema.leaveRequests.deletedAt))).get();
}

async function loadFiles(db: Db, ids: string[]) {
  const out = new Map<string, typeof schema.files.$inferSelect>();
  for (let i = 0; i < ids.length; i += 50) {
    const rows = await db.select().from(schema.files).where(inArray(schema.files.id, ids.slice(i, i + 50))).all();
    for (const r of rows) out.set(r.id, r);
  }
  return out;
}

/**
 * Requests as the API returns them, with the full detail (reason, attachment). Callers only pass
 * rows the viewer may read in full: their own, or any when they are a Superadmin. (4 queries)
 */
export async function toRequests(c: Context<AppEnv>, db: Db, viewer: Viewer, rows: readonly RequestRow[]): Promise<LeaveRequest[]> {
  if (rows.length === 0) return [];
  const people = [...new Set(rows.flatMap((r) => [r.userId, r.coverUserId, r.decidedBy, r.recordedBy]).filter((id): id is string => !!id))];
  const [refs, types, files] = await Promise.all([
    loadPersonRefs(db, apiOrigin(c), people),
    loadTypes(db),
    loadFiles(db, rows.map((r) => r.attachmentFileId).filter((id): id is string => !!id)),
  ]);
  const today = todayKey();
  const ref = (id: string | null) => (id ? refOrPlaceholder(refs, id) : null);
  return rows.map((r) => {
    const type = types.find((t) => t.id === r.typeId);
    const file = r.attachmentFileId ? files.get(r.attachmentFileId) : undefined;
    const mine = r.userId === viewer.id;
    return {
      id: r.id,
      person: refOrPlaceholder(refs, r.userId),
      type: { id: r.typeId, name: type?.name ?? "Leave", code: type?.code ?? "leave" },
      startOn: r.startOn,
      endOn: r.endOn,
      part: r.part,
      halfDays: r.halfDays,
      reason: r.reason,
      attachment: file ? { fileId: file.id, name: file.filename, contentType: file.contentType, sizeBytes: file.sizeBytes } : null,
      cover: ref(r.coverUserId),
      status: r.status,
      decidedBy: ref(r.decidedBy),
      decidedAt: iso(r.decidedAt),
      decisionNote: r.decisionNote,
      recordedBy: ref(r.recordedBy),
      selfApproved: r.selfApproved,
      createdAt: new Date(r.createdAt).toISOString(),
      canWithdraw: mine && r.status === "pending",
      canCancel: r.status === "approved" && (isSuperadmin(viewer) || (mine && today < r.startOn)),
    };
  });
}

/** A request's history in words, newest first (2 queries). */
export async function historyOf(c: Context<AppEnv>, db: Db, row: RequestRow): Promise<LeaveHistoryEntry[]> {
  const rows = await db.select().from(schema.leaveRequestHistory).where(eq(schema.leaveRequestHistory.requestId, row.id)).orderBy(desc(schema.leaveRequestHistory.changedAt)).all();
  const refs = await loadPersonRefs(db, apiOrigin(c), rows.map((r) => r.changedBy));
  const days = `${leaveDaysLabel(row.halfDays)}, ${leaveSpan(row.startOn, row.endOn)}`;
  const words: Record<LeaveHistoryEntry["action"], string> = {
    requested: `Asked for ${days}`,
    recorded: `Recorded as approved leave, ${days}`,
    approved: "Approved",
    declined: "Declined",
    withdrawn: "Withdrawn",
    restored: "Brought back after withdrawing",
    cancelled: "Cancelled",
  };
  return rows.map((h) => {
    const note = (h.newValue as { note?: string } | null)?.note;
    return {
      id: h.id,
      action: h.action,
      summary: note && (h.action === "declined" || h.action === "cancelled") ? `${words[h.action]}: ${note}` : words[h.action],
      actor: refOrPlaceholder(refs, h.changedBy),
      at: new Date(h.changedAt).toISOString(),
    };
  });
}

export function toHoliday(row: typeof schema.holidays.$inferSelect): Holiday {
  return { id: row.id, day: row.day, name: row.name, entityId: (row.entityScope as EntityId | null) ?? null };
}

/**
 * Who is off between two days, and the holidays in that range. Everyone but Superadmins (and the
 * person) sees "On leave" only: no type, no reason, no pending requests. (up to 6 queries)
 */
export async function loadCalendar(c: Context<AppEnv>, db: Db, viewer: Viewer, from: string, to: string, entity: EntityId | "all" = "all"): Promise<LeaveCalendar> {
  const superadmin = isSuperadmin(viewer);
  const rows = await db
    .select({ r: schema.leaveRequests })
    .from(schema.leaveRequests)
    .innerJoin(schema.users, eq(schema.users.id, schema.leaveRequests.userId))
    .where(
      and(
        inArray(schema.leaveRequests.status, superadmin ? ["approved", "pending"] : ["approved"]),
        isNull(schema.leaveRequests.deletedAt),
        eq(schema.users.status, "active"),
        lte(schema.leaveRequests.startOn, to),
        gte(schema.leaveRequests.endOn, from),
      ),
    )
    .orderBy(schema.leaveRequests.startOn)
    .all();
  const requests = rows.map((x) => x.r);
  const userIds = [...new Set(requests.map((r) => r.userId))];
  const [refs, entities, types, holidayRows] = await Promise.all([loadPersonRefs(db, apiOrigin(c), userIds), entitiesOf(db, userIds), loadTypes(db), loadHolidayRows(db, from, to)]);
  const entries: LeaveCalendarEntry[] = requests
    .filter((r) => entity === "all" || (entities.get(r.userId) ?? []).includes(entity))
    .map((r) => {
      const full = superadmin || r.userId === viewer.id;
      const type = types.find((t) => t.id === r.typeId);
      return {
        id: r.id,
        person: refOrPlaceholder(refs, r.userId),
        entityIds: (entities.get(r.userId) ?? []) as EntityId[],
        startOn: r.startOn,
        endOn: r.endOn,
        part: r.part,
        halfDays: r.halfDays,
        status: r.status as "approved" | "pending",
        redacted: !full,
        ...(full ? { type: { id: r.typeId, name: type?.name ?? "Leave", code: type?.code ?? "leave" }, reason: r.reason } : {}),
      };
    });
  const holidays = holidayRows.filter((h) => entity === "all" || h.entityScope === null || h.entityScope === entity).map(toHoliday);
  return { from, to, entries, holidays };
}
