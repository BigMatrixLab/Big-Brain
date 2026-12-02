import { schema, type Db } from "@big-brain/db";
import { homeRoutes } from "@big-brain/shared";
import type { SearchResult } from "@big-brain/types";
import { asc } from "drizzle-orm";
import { likeAny } from "../../common/like";

/** Funds by name, code or award id (1 query). Superadmin only: the caller decides who may ask. */
export async function searchFunds(db: Db, q: string, limit: number): Promise<SearchResult[]> {
  const f = schema.funds;
  const rows = await db
    .select({ id: f.id, name: f.name, code: f.code, source: f.source })
    .from(f)
    .where(likeAny(q, f.name, f.code, f.awardId))
    .orderBy(asc(f.name))
    .limit(limit)
    .all();
  return rows.map((r) => ({ kind: "fund", id: r.id, title: r.name, subtitle: r.code ?? r.source, href: homeRoutes.fund(r.id) }));
}
