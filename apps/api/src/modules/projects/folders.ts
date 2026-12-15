import { schema, type Db } from "@big-brain/db";
import type { ProjectEntryKind } from "@big-brain/types";
import { and, eq, isNull } from "drizzle-orm";
import { conflict, notFound } from "../../common/errors";

/*
 * Folders of a project's Files tab, shared by everyone in the project (project_folders). Which folder a project file
 * or a project document sits in is a row in project_folder_items; no row means the top level. The rules match the
 * Documents explorer (apps/api/src/modules/documents/explorer.ts): names are free once per level, folders nest 8 deep.
 */

/** Folders one project may have, and how deep they nest. */
export const MAX_FOLDERS = 500;
export const MAX_DEPTH = 8;
/** The most files and documents one folder level returns. */
export const ENTRY_LIMIT = 300;

export type FolderRow = typeof schema.projectFolders.$inferSelect;

export async function foldersOf(db: Db, projectId: string): Promise<FolderRow[]> {
  return db.select().from(schema.projectFolders).where(and(eq(schema.projectFolders.projectId, projectId), isNull(schema.projectFolders.deletedAt))).all();
}

/** A folder of this project, or 404. */
export async function folderOf(db: Db, projectId: string, id: string): Promise<FolderRow> {
  const row = await db
    .select()
    .from(schema.projectFolders)
    .where(and(eq(schema.projectFolders.id, id), eq(schema.projectFolders.projectId, projectId), isNull(schema.projectFolders.deletedAt)))
    .get();
  return row ?? notFound("That folder");
}

export function depthOf(folders: readonly { id: string; parentId: string | null }[], id: string | null): number {
  const parent = new Map(folders.map((f) => [f.id, f.parentId]));
  let depth = 0;
  for (let at = id; at; at = parent.get(at) ?? null) {
    depth += 1;
    if (depth > 64) break;
  }
  return depth;
}

/** The folder and every folder inside it. */
export function descendantsOf(folders: readonly { id: string; parentId: string | null }[], id: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length; i += 1) for (const f of folders) if (f.parentId === out[i]) out.push(f.id);
  return out;
}

export function assertNameFree(folders: readonly { id: string; parentId: string | null; name: string }[], parentId: string | null, name: string, exceptId?: string): void {
  const same = name.toLowerCase();
  if (folders.some((f) => f.id !== exceptId && f.parentId === parentId && f.name.toLowerCase() === same)) conflict(`There is already a folder called "${name}" here.`);
}

/** Puts one file or document in a folder, or back at the top level with `folderId` null. */
export function placeStatement(db: Db, projectId: string, kind: ProjectEntryKind, itemId: string, folderId: string | null) {
  return folderId
    ? db
        .insert(schema.projectFolderItems)
        .values({ projectId, itemKind: kind, itemId, folderId })
        .onConflictDoUpdate({ target: [schema.projectFolderItems.projectId, schema.projectFolderItems.itemKind, schema.projectFolderItems.itemId], set: { folderId } })
    : db
        .delete(schema.projectFolderItems)
        .where(and(eq(schema.projectFolderItems.projectId, projectId), eq(schema.projectFolderItems.itemKind, kind), eq(schema.projectFolderItems.itemId, itemId)));
}
