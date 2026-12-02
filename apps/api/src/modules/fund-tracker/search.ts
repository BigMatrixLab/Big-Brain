import { schema, type Db } from "@big-brain/db";
import { homeRoutes } from "@big-brain/shared";
import type { SearchResult } from "@big-brain/types";
import { and, asc, isNull } from "drizzle-orm";
import { likeAny } from "../../common/like";

/** Funding calls (not deleted) by title or funder (1 query). Superadmin only: the caller decides who may ask. */
export async function searchFundCalls(db: Db, q: string, limit: number): Promise<SearchResult[]> {
  const o = schema.fundOpportunities;
  const rows = await db
    .select({ id: o.id, title: o.title, funder: o.funder })
    .from(o)
    .where(and(isNull(o.deletedAt), likeAny(q, o.title, o.funder)))
    .orderBy(asc(o.title))
    .limit(limit)
    .all();
  return rows.map((r) => ({ kind: "funding_call", id: r.id, title: r.title, subtitle: r.funder, href: homeRoutes.fundCall(r.id) }));
}
