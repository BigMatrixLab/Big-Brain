import { schema, type Db } from "@big-brain/db";
import { homeRoutes } from "@big-brain/shared";
import type { SearchResult } from "@big-brain/types";
import { and, desc, eq, isNull, ne, type SQL } from "drizzle-orm";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { likeAny } from "../../common/like";
import { titleFor } from "./helpers";

/**
 * Documents the viewer can open, by title (the type's name), reference number or party (client, payee, vendor). Admins and Superadmins open every
 * live document in the Document Hub; everyone else only their own issued or revoked ones (never drafts), as in
 * My documents. 1 query.
 */
export async function searchDocuments(db: Db, viewer: Viewer, q: string, limit: number): Promise<SearchResult[]> {
  const d = schema.documents;
  const t = schema.documentTypes;
  const admin = isAdmin(viewer);
  // The party (payee, client, vendor) of documents not tied to a person is searchable too.
  const where: SQL[] = [isNull(d.deletedAt), likeAny(q, t.name, d.referenceNo, d.clientName)];
  if (!admin) where.push(eq(d.subjectUserId, viewer.id), ne(d.status, "draft"));
  const rows = await db
    .select({ id: d.id, typeId: d.documentTypeId, typeName: t.name, partyField: t.partyField, data: d.data, referenceNo: d.referenceNo, status: d.status })
    .from(d)
    .innerJoin(t, eq(t.id, d.documentTypeId))
    .where(and(...where))
    .orderBy(desc(d.updatedAt))
    .limit(limit)
    .all();
  return rows.map((r) => ({
    kind: "document",
    id: r.id,
    title: titleFor(r.typeId, r.typeName, r.data, r.partyField),
    subtitle: r.referenceNo ?? "Draft",
    href: homeRoutes.document(r.id, admin),
  }));
}
