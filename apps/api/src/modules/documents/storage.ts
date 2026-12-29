import { schema, type Db } from "@big-brain/db";
import type { StorageUsage, StoredFile } from "@big-brain/types";
import {
  STORAGE_LIMIT_BYTES,
  STORAGE_WARN_BYTES,
  categoryPath,
  entityName,
  exportPath,
  moduleLabel,
} from "@big-brain/api-client/modules/documents-hub";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { loadCategories } from "./hub";

/*
 * Storage meter and export (feature plan, "Storage meter and export"; decision 0018). Superadmin only;
 * the routes check. Sizes come from the files table, which records every stored file.
 */

export async function storageUsage(db: Db): Promise<StorageUsage> {
  const rows = await db
    .select({ module: schema.files.ownerModule, bytes: sql<number>`coalesce(sum(${schema.files.sizeBytes}), 0)`, files: sql<number>`count(*)` })
    .from(schema.files)
    .groupBy(schema.files.ownerModule)
    .all();
  const modules = rows
    .map((r) => ({ module: r.module, label: moduleLabel(r.module), bytes: Number(r.bytes), files: Number(r.files) }))
    .sort((a, b) => b.bytes - a.bytes);
  return {
    usedBytes: modules.reduce((s, m) => s + m.bytes, 0),
    limitBytes: STORAGE_LIMIT_BYTES,
    warnBytes: STORAGE_WARN_BYTES,
    files: modules.reduce((s, m) => s + m.files, 0),
    modules,
  };
}

/**
 * The pictures of notes everyone in a project may read. A locked note's pictures stay out of the export, like the note
 * itself: it is for its author and the people they chose, not for Superadmins.
 */
async function openNoteImages(db: Db, fileId?: string): Promise<Set<string>> {
  const { projectNoteImages: images, projectNotes: notes } = schema;
  const rows = await db
    .select({ fileId: images.fileId })
    .from(images)
    .innerJoin(notes, eq(notes.id, images.noteId))
    .where(and(isNull(notes.visibleTo), fileId ? eq(images.fileId, fileId) : undefined))
    .all();
  return new Set(rows.map((r) => r.fileId));
}

/** Whether the export may hold this file: everything but the pictures of locked notes. */
export async function isExportable(db: Db, file: { id: string; ownerModule: string }): Promise<boolean> {
  return file.ownerModule !== "note" || (await openNoteImages(db, file.id)).has(file.id);
}

/** Every stored file with a readable export path (Entity/Category/Title.ext). About seven queries. Pictures of locked notes are left out. */
export async function storedFiles(db: Db): Promise<StoredFile[]> {
  const [stored, openImages] = await Promise.all([db.select().from(schema.files).orderBy(desc(schema.files.createdAt)).all(), openNoteImages(db)]);
  const files = stored.filter((f) => f.ownerModule !== "note" || openImages.has(f.id));
  const ids = files.map((f) => f.id);
  if (ids.length === 0) return [];
  const [library, people, categories, users, projects] = await Promise.all([
    db
      .select({ fileId: schema.libraryFiles.fileId, version: schema.libraryFiles.version, item: schema.libraryItems })
      .from(schema.libraryFiles)
      .innerJoin(schema.libraryItems, eq(schema.libraryItems.id, schema.libraryFiles.itemId))
      .all(),
    db.select().from(schema.personFiles).where(inArray(schema.personFiles.fileId, ids)).all(),
    loadCategories(db),
    db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).all(),
    db.select({ id: schema.projects.id, name: schema.projects.name }).from(schema.projects).all(),
  ]);
  const libraryOf = new Map(library.map((l) => [l.fileId, l]));
  const personOf = new Map(people.map((p) => [p.fileId, p]));
  const nameOf = new Map(users.map((u) => [u.id, u.name]));
  const projectOf = new Map(projects.map((p) => [p.id, p.name]));
  const used = new Map<string, number>();
  const unique = (path: string) => {
    const n = (used.get(path) ?? 0) + 1;
    used.set(path, n);
    return n === 1 ? path : path.replace(/(\.[a-z0-9]{1,8})?$/i, (ext) => ` (${n})${ext}`);
  };

  return files.map((f) => {
    const lib = libraryOf.get(f.id);
    const person = personOf.get(f.id);
    let entity: string | null = null;
    let project: string | null = null;
    let owner: string | null = nameOf.get(f.uploadedBy) ?? null;
    let path: string;
    if (lib) {
      entity = entityName(lib.item.entity);
      project = lib.item.projectId ? (projectOf.get(lib.item.projectId) ?? null) : null;
      const [top, sub] = categoryPath(categories, lib.item.categoryId).split(" › ");
      path = exportPath({ entity, folder: top ?? "Other", subfolder: sub, title: lib.item.title, fileName: f.filename, version: lib.version });
    } else if (person) {
      entity = entityName(person.entityId);
      project = person.projectId ? (projectOf.get(person.projectId) ?? null) : null;
      owner = nameOf.get(person.userId) ?? owner;
      path = exportPath({ entity: "People", folder: owner ?? "Unknown", title: person.title, fileName: f.filename });
    } else {
      path = exportPath({ entity: null, folder: moduleLabel(f.ownerModule), title: f.filename, fileName: f.filename });
    }
    return {
      id: f.id,
      name: f.filename,
      module: f.ownerModule,
      moduleLabel: moduleLabel(f.ownerModule),
      entity,
      project,
      owner,
      uploadedAt: new Date(f.createdAt).toISOString(),
      size: f.sizeBytes,
      sha256: f.sha256,
      storageKey: f.r2Key,
      path: unique(path),
    };
  });
}
