import { schema, type Db } from "@big-brain/db";
import { homeRoutes } from "@big-brain/shared";
import { and, desc, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import { eventId, olderThan, type TimelineOptions, type TimelineRow } from "../../common/timeline";

// Funding call history as timeline rows (docs/01-product/connected-plan.md, Phase 4). Superadmins only: callers check.

const VERB: Record<string, string> = {
  created: "added",
  edited: "edited",
  moved: "moved",
  approved: "approved",
  archived: "archived",
  restored: "restored",
  file_added: "attached a file to",
  file_removed: "removed a file from",
};

async function rows(db: Db, where: SQL | undefined, opts: TimelineOptions): Promise<TimelineRow[]> {
  const h = schema.fundOpportunityHistory;
  const o = schema.fundOpportunities;
  const found = await db
    .select({ id: h.id, at: h.changedAt, action: h.action, actorId: h.changedBy, callId: o.id, title: o.title })
    .from(h)
    .innerJoin(o, eq(o.id, h.opportunityId))
    .where(and(isNull(o.deletedAt), where, olderThan(opts.before, "call", h.changedAt, h.id)))
    .orderBy(desc(h.changedAt), desc(h.id))
    .limit(opts.limit + 1)
    .all();
  return found.map((e) => ({
    id: eventId("call", e.id),
    at: e.at,
    kind: "fund_tracker",
    summary: `${VERB[e.action] ?? "changed"} funding call ${e.title}`,
    actorId: e.actorId,
    href: homeRoutes.fundCall(e.callId),
  }));
}

/** What one person did on funding calls (1 query). */
export function historyForPerson(db: Db, personId: string, opts: TimelineOptions): Promise<TimelineRow[]> {
  return rows(db, eq(schema.fundOpportunityHistory.changedBy, personId), opts);
}

/** Funding calls that point at the project, or whose fund pays for it (1 query). */
export function historyForProject(db: Db, projectId: string, opts: TimelineOptions): Promise<TimelineRow[]> {
  const o = schema.fundOpportunities;
  const viaFund = sql`${o.fundId} in (select ${schema.funds.id} from ${schema.funds} where ${schema.funds.projectId} = ${projectId})`;
  return rows(db, or(eq(o.projectId, projectId), viaFund), opts);
}
