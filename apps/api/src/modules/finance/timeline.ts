import { schema, type Db } from "@big-brain/db";
import { homeRoutes } from "@big-brain/shared";
import { and, desc, eq, isNull, type SQL } from "drizzle-orm";
import { eventId, olderThan, type TimelineOptions, type TimelineRow } from "../../common/timeline";

/*
 * Finance history as timeline rows (docs/01-product/connected-plan.md, Phase 4). Callers decide who may see it
 * (the Money tab rule: Superadmins, and the person for their own requests). Summaries never hold amounts.
 */

const VERB: Record<string, string> = {
  submitted: "submitted",
  withdrawn: "withdrew",
  restored: "restored",
  approved: "approved",
  rejected: "rejected",
  paid: "marked as paid",
};

async function requestRows(db: Db, where: SQL, opts: TimelineOptions): Promise<TimelineRow[]> {
  const h = schema.expenseRequestHistory;
  const r = schema.expenseRequests;
  const found = await db
    .select({ id: h.id, at: h.at, action: h.action, actorId: h.actorId, reference: r.reference })
    .from(h)
    .innerJoin(r, eq(r.id, h.expenseRequestId))
    .where(and(isNull(r.deletedAt), where, olderThan(opts.before, "expense", h.at, h.id)))
    .orderBy(desc(h.at), desc(h.id))
    .limit(opts.limit + 1)
    .all();
  return found.map((e) => ({
    id: eventId("expense", e.id),
    at: e.at,
    kind: "finance",
    summary: `${VERB[e.action] ?? e.action} expense request ${e.reference}`,
    actorId: e.actorId,
  }));
}

/** Events on one person's expense requests (1 query). Never salaries. */
export function historyForPerson(db: Db, personId: string, opts: TimelineOptions): Promise<TimelineRow[]> {
  return requestRows(db, eq(schema.expenseRequests.requesterId, personId), opts);
}

/** Events on a project's expense requests and on the funds that pay for it (2 queries). */
export async function historyForProject(db: Db, projectId: string, opts: TimelineOptions): Promise<TimelineRow[]> {
  const fh = schema.fundHistory;
  const [requests, funds] = await Promise.all([
    requestRows(db, eq(schema.expenseRequests.projectId, projectId), opts),
    db
      .select({ id: fh.id, at: fh.changedAt, action: fh.action, actorId: fh.changedBy, fundId: fh.fundId, name: schema.funds.name })
      .from(fh)
      .innerJoin(schema.funds, eq(schema.funds.id, fh.fundId))
      .where(and(eq(schema.funds.projectId, projectId), olderThan(opts.before, "fund", fh.changedAt, fh.id)))
      .orderBy(desc(fh.changedAt), desc(fh.id))
      .limit(opts.limit + 1)
      .all(),
  ]);
  const fundRows = funds.map(
    (e): TimelineRow => ({
      id: eventId("fund", e.id),
      at: e.at,
      kind: "finance",
      summary: `${e.action === "created" ? "added" : e.action === "edited" ? "edited" : "changed"} fund ${e.name}`,
      actorId: e.actorId,
      href: homeRoutes.fund(e.fundId),
    }),
  );
  return [...requests, ...fundRows];
}
