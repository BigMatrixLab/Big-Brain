import { schema, type Db } from "@big-brain/db";
import type { LibraryAccess } from "@big-brain/types";
import { and, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { registerFileAccess } from "../../common/files";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";

// Who may read library documents: Admins and Superadmins all; a Member only non-archived,
// non-confidential documents linked to a project they belong to.

const docs = schema.libraryDocuments;
type DocRow = typeof docs.$inferSelect;

export async function memberProjectIds(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ id: schema.projectMembers.projectId })
    .from(schema.projectMembers)
    .where(and(eq(schema.projectMembers.userId, userId), isNull(schema.projectMembers.removedAt)))
    .all();
  return rows.map((r) => r.id);
}

/** The WHERE part a Member's reads must carry. */
export function memberVisible(projectIds: string[]): SQL {
  const inProject = projectIds.length > 0 ? inArray(docs.projectId, projectIds) : sql`0`;
  return and(isNull(docs.archivedAt), eq(docs.confidential, false), inProject) as SQL;
}

/** Same rule on a loaded row. */
export function canSee(viewer: Viewer, row: Pick<DocRow, "archivedAt" | "confidential" | "projectId">, projectIds: string[]): boolean {
  if (isAdmin(viewer)) return true;
  return row.archivedAt === null && !row.confidential && row.projectId !== null && projectIds.includes(row.projectId);
}

export async function libraryAccess(db: Db, viewer: Viewer): Promise<LibraryAccess> {
  if (isAdmin(viewer)) return { canView: true, canManage: true };
  const ids = await memberProjectIds(db, viewer.id);
  if (ids.length === 0) return { canView: false, canManage: false };
  const hit = await db.select({ id: docs.id }).from(docs).where(memberVisible(ids)).limit(1).get();
  return { canView: !!hit, canManage: false };
}

// Confidential files are served only through GET /v1/library/:id/versions/:versionId/url,
// which writes the audit row; the generic file URL route refuses them (except to the uploader).
registerFileAccess("library", async (c, viewer, file) => {
  const db = c.var.db;
  const row = await db
    .select({ d: docs })
    .from(schema.libraryDocumentFiles)
    .innerJoin(docs, eq(docs.id, schema.libraryDocumentFiles.documentId))
    .where(eq(schema.libraryDocumentFiles.fileId, file.id))
    .get();
  if (!row) return isAdmin(viewer);
  if (row.d.confidential) return false;
  if (isAdmin(viewer)) return true;
  return canSee(viewer, row.d, await memberProjectIds(db, viewer.id));
});
