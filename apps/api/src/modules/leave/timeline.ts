import { schema, type Db } from "@big-brain/db";
import { formatShortDayKey } from "@big-brain/shared";
import { and, desc, eq, isNull } from "drizzle-orm";
import { eventId, olderThan, type TimelineOptions, type TimelineRow } from "../../common/timeline";

// Leave history as timeline rows (docs/01-product/connected-plan.md, Phase 4). Callers check the Leave tab rule: Superadmins and the person.

const VERB: Record<string, string> = {
  requested: "requested leave",
  recorded: "recorded leave",
  approved: "approved leave",
  declined: "declined leave",
  withdrawn: "withdrew leave",
  restored: "brought back leave",
  cancelled: "cancelled leave",
};

/** Events on one person's leave requests, whoever made them (1 query). */
export async function historyForPerson(db: Db, personId: string, opts: TimelineOptions): Promise<TimelineRow[]> {
  const h = schema.leaveRequestHistory;
  const r = schema.leaveRequests;
  const found = await db
    .select({ id: h.id, at: h.changedAt, action: h.action, actorId: h.changedBy, startOn: r.startOn, endOn: r.endOn })
    .from(h)
    .innerJoin(r, eq(r.id, h.requestId))
    .where(and(eq(r.userId, personId), isNull(r.deletedAt), olderThan(opts.before, "leave", h.changedAt, h.id)))
    .orderBy(desc(h.changedAt), desc(h.id))
    .limit(opts.limit + 1)
    .all();
  return found.map((e) => ({
    id: eventId("leave", e.id),
    at: e.at,
    kind: "leave",
    summary: `${VERB[e.action] ?? "changed leave"} for ${e.startOn === e.endOn ? formatShortDayKey(e.startOn) : `${formatShortDayKey(e.startOn)} to ${formatShortDayKey(e.endOn)}`}`,
    actorId: e.actorId,
  }));
}
