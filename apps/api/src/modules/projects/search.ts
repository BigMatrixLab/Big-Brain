import { schema, type Db } from "@big-brain/db";
import { homeRoutes } from "@big-brain/shared";
import type { SearchResult } from "@big-brain/types";
import { and, asc, desc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { likeAny } from "../../common/like";

/** Search over what the viewer can see in the projects module (members: their projects; Admins and Superadmins: all). */

const memberOf = (viewerId: string) =>
  inArray(
    schema.projects.id,
    // A subquery, so it costs no extra D1 query.
    sql`(select ${schema.projectMembers.projectId} from ${schema.projectMembers} where ${schema.projectMembers.userId} = ${viewerId} and ${schema.projectMembers.removedAt} is null)`,
  );

function visible(viewer: Viewer): SQL {
  const active = eq(schema.projects.status, "active");
  return (isAdmin(viewer) ? active : and(active, memberOf(viewer.id))) as SQL;
}

/** Projects by name or key (1 query). */
export async function searchProjects(db: Db, viewer: Viewer, q: string, limit: number): Promise<SearchResult[]> {
  const rows = await db
    .select({ id: schema.projects.id, name: schema.projects.name, key: schema.projects.key })
    .from(schema.projects)
    .where(and(visible(viewer), likeAny(q, schema.projects.name, schema.projects.key)))
    .orderBy(asc(schema.projects.name))
    .limit(limit)
    .all();
  return rows.map((r) => ({ kind: "project", id: r.id, title: r.name, subtitle: r.key, href: homeRoutes.project(r.id) }));
}

/** Open cards of visible projects by reference or title; an exact reference comes first (1 query). */
export async function searchCards(db: Db, viewer: Viewer, q: string, limit: number): Promise<SearchResult[]> {
  const c = schema.cards;
  const rows = await db
    .select({ id: c.id, reference: c.reference, title: c.title, projectId: c.projectId, projectName: schema.projects.name })
    .from(c)
    .innerJoin(schema.projects, eq(schema.projects.id, c.projectId))
    .where(and(visible(viewer), isNull(c.archivedAt), likeAny(q, c.reference, c.title)))
    .orderBy(desc(sql`lower(${c.reference}) = ${q.toLowerCase()}`), asc(c.reference))
    .limit(limit)
    .all();
  return rows.map((r) => ({ kind: "card", id: r.id, title: `${r.reference} ${r.title}`, subtitle: r.projectName, href: homeRoutes.board(r.projectId, r.reference) }));
}
