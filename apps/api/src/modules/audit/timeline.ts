import { schema, type Db } from "@big-brain/db";
import { and, desc, eq, or } from "drizzle-orm";
import { eventId, olderThan, type TimelineOptions, type TimelineRow } from "../../common/timeline";

// Audit lines about or by a person, as timeline rows (docs/01-product/connected-plan.md, Phase 4).
// Same match as the Account tab's Recent activity. Superadmins only: the caller checks.

/** "Changed role" becomes "changed role"; "PDF exported" and "2FA reset" keep their capitals. */
function afterName(details: string): string {
  const [first = "", second = ""] = details;
  return second && second === second.toUpperCase() && second !== second.toLowerCase() ? details : first.toLowerCase() + details.slice(1);
}

/** Audit lines where the person acted or is the target (1 query). */
export async function historyForPerson(db: Db, personId: string, opts: TimelineOptions): Promise<TimelineRow[]> {
  const a = schema.auditLog;
  const found = await db
    .select({ id: a.id, at: a.createdAt, actorId: a.actorId, details: a.details })
    .from(a)
    .where(and(or(eq(a.actorId, personId), and(eq(a.targetType, "person"), eq(a.targetId, personId))), olderThan(opts.before, "audit", a.createdAt, a.id)))
    .orderBy(desc(a.createdAt), desc(a.id))
    .limit(opts.limit + 1)
    .all();
  return found.map((e) => ({ id: eventId("audit", e.id), at: e.at, kind: "audit", summary: afterName(e.details), actorId: e.actorId }));
}
