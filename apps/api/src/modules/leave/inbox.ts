import { schema, type Db } from "@big-brain/db";
import type { ApprovalItem } from "@big-brain/types";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { loadTypes } from "./service";

/*
 * Exported service of the leave module for Home's approvals inbox. Superadmin only: the caller
 * decides who may see it.
 */

const req = schema.leaveRequests;

export type PendingLeaveItem = Extract<ApprovalItem, { kind: "leave" }>;

/** Pending leave requests, oldest asked first, at most `limit`, and how many are waiting in all (4 queries). */
export async function pendingLeaveForInbox(db: Db, origin: string, limit: number): Promise<{ count: number; items: PendingLeaveItem[] }> {
  const where = and(eq(req.status, "pending"), isNull(req.deletedAt));
  const [total, rows, types] = await Promise.all([
    db.select({ n: sql<number>`count(*)` }).from(req).where(where).get(),
    db.select().from(req).where(where).orderBy(asc(req.createdAt), asc(req.id)).limit(Math.max(0, limit)).all(),
    loadTypes(db),
  ]);
  const refs = await loadPersonRefs(db, origin, rows.map((r) => r.userId));
  return {
    count: Number(total?.n ?? 0),
    items: rows.map((r) => ({
      kind: "leave" as const,
      id: r.id,
      requester: refOrPlaceholder(refs, r.userId),
      typeName: types.find((t) => t.id === r.typeId)?.name ?? "Leave",
      from: r.startOn,
      to: r.endOn,
      days: r.halfDays / 2,
      submittedAt: new Date(r.createdAt).toISOString(),
    })),
  };
}
