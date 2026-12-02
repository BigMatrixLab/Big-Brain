import { schema, type Db } from "@big-brain/db";
import { homeRoutes } from "@big-brain/shared";
import type { SearchResult } from "@big-brain/types";
import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { likeAny } from "../../common/like";
import { peopleLedBy } from "../projects/service";

/**
 * Active people whose name or email contains `q`, limited to those whose profile the viewer may open
 * (the same rule as ./access.ts: Admins and Superadmins everyone, others themselves and the people they lead).
 * 1 to 3 queries.
 */
export async function searchPeople(db: Db, viewer: Pick<Viewer, "id" | "level">, q: string, limit: number): Promise<SearchResult[]> {
  const u = schema.users;
  const where: SQL[] = [eq(u.status, "active"), likeAny(q, u.name, u.email)];
  if (!isAdmin(viewer)) where.push(inArray(u.id, [viewer.id, ...(await peopleLedBy(db, viewer.id))]));
  const rows = await db
    .select({ id: u.id, name: u.name, role: schema.roles.name })
    .from(u)
    .innerJoin(schema.roles, eq(schema.roles.id, u.roleId))
    .where(and(...where))
    .orderBy(asc(u.name))
    .limit(limit)
    .all();
  return rows.map((r) => ({ kind: "person", id: r.id, title: r.name, subtitle: r.role, href: homeRoutes.person(r.id) }));
}
