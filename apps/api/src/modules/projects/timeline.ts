import { schema, type Db } from "@big-brain/db";
import { homeRoutes } from "@big-brain/shared";
import { and, desc, eq, inArray, type SQL } from "drizzle-orm";
import { eventId, olderThan, type TimelineOptions, type TimelineRow } from "../../common/timeline";

// Card history as timeline rows (docs/01-product/connected-plan.md, Phase 4). The routes check who may see which project.

const h = schema.cardHistory;
const SOURCE = "card";

async function rows(db: Db, where: SQL | undefined, opts: TimelineOptions): Promise<TimelineRow[]> {
  const found = await db
    .select({ id: h.id, at: h.at, summary: h.summary, actorId: h.actorId, projectId: h.projectId, reference: schema.cards.reference })
    .from(h)
    .leftJoin(schema.cards, eq(schema.cards.id, h.cardId))
    .where(and(where, olderThan(opts.before, SOURCE, h.at, h.id)))
    .orderBy(desc(h.at), desc(h.id))
    .limit(opts.limit + 1)
    .all();
  return found.map((r) => {
    const ref = r.reference;
    // "moved this card from A to B" names the card by its reference; project-level events stay as written.
    const summary = !ref ? r.summary : r.summary.includes("this card") ? r.summary.replace("this card", ref) : `${r.summary} on ${ref}`;
    return {
      id: eventId(SOURCE, r.id),
      at: r.at,
      kind: "card",
      summary,
      actorId: r.actorId,
      href: ref ? homeRoutes.board(r.projectId, ref) : homeRoutes.project(r.projectId),
    };
  });
}

/** Everything done in one project, newest first (1 query). */
export function historyForProject(db: Db, projectId: string, opts: TimelineOptions): Promise<TimelineRow[]> {
  return rows(db, eq(h.projectId, projectId), opts);
}

/** What one person did, limited to `projectIds` (null means every project) (1 query). */
export async function historyForPerson(db: Db, personId: string, projectIds: readonly string[] | null, opts: TimelineOptions): Promise<TimelineRow[]> {
  if (projectIds && projectIds.length === 0) return [];
  return rows(db, and(eq(h.actorId, personId), projectIds ? inArray(h.projectId, [...projectIds]) : undefined), opts);
}
