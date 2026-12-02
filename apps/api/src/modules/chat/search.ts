import { schema, type Db } from "@big-brain/db";
import { homeRoutes } from "@big-brain/shared";
import type { SearchResult } from "@big-brain/types";
import { and, asc, eq, inArray, ne, or, sql, type SQL } from "drizzle-orm";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { likeAny } from "../../common/like";

const KIND_WORD = { company: "Company channel", project: "Project channel", private: "Private channel" } as const;

/**
 * Channels the viewer can read, by name (never message bodies, never DMs). The same rule as canRead in ./access.ts:
 * company channels for everyone, project channels for members, Admins and Superadmins, private channels for members
 * only. 1 query, and no Durable Object call.
 */
export async function searchChannels(db: Db, viewer: Viewer, q: string, limit: number): Promise<SearchResult[]> {
  const c = schema.conversations;
  const mine = sql`(select ${schema.conversationMembers.conversationId} from ${schema.conversationMembers} where ${schema.conversationMembers.userId} = ${viewer.id} and ${schema.conversationMembers.leftAt} is null)`;
  const readable: SQL[] = [eq(c.kind, "company"), and(eq(c.kind, "private"), inArray(c.id, mine)) as SQL];
  readable.push((isAdmin(viewer) ? eq(c.kind, "project") : and(eq(c.kind, "project"), inArray(c.id, mine))) as SQL);
  const rows = await db
    .select({ id: c.id, name: c.name, kind: c.kind })
    .from(c)
    .where(and(ne(c.kind, "dm"), or(...readable) as SQL, likeAny(q, c.name)))
    .orderBy(asc(c.name))
    .limit(limit)
    .all();
  return rows.map((r) => ({ kind: "channel", id: r.id, title: `#${r.name}`, subtitle: KIND_WORD[r.kind as keyof typeof KIND_WORD], href: homeRoutes.chat(r.id) }));
}
