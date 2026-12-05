import { schema, type Db } from "@big-brain/db";
import type { FileManifestPage, FileManifestRow, FileUrls, StorageUsage } from "@big-brain/types";
import { and, asc, count, eq, gt, inArray, isNotNull, or, sql, sum } from "drizzle-orm";
import type { Context } from "hono";
import { invalid } from "../../common/errors";
import { downloadUrl } from "../../common/files";
import type { AppEnv } from "../../env";
import { entityLabel, libraryPath, otherPath } from "./manifest-path";

// Storage meter and file manifest for Superadmins (decision 0018).

const GIB = 1024 ** 3;
export const LIMIT_BYTES = 10 * GIB;
export const WARN_BYTES = 8 * GIB;
export const MANIFEST_PAGE = 500;
const files = schema.files;

/** One query: bytes and file counts per owner module, confirmed files only. */
export async function storageUsage(db: Db): Promise<StorageUsage> {
  const rows = await db
    .select({ module: files.ownerModule, bytes: sum(files.sizeBytes).mapWith(Number), files: count() })
    .from(files)
    .where(isNotNull(files.confirmedAt))
    .groupBy(files.ownerModule)
    .all();
  const byModule = rows.map((r) => ({ module: r.module, bytes: r.bytes ?? 0, files: r.files })).sort((a, b) => b.bytes - a.bytes || a.module.localeCompare(b.module));
  return { totalBytes: byModule.reduce((n, r) => n + r.bytes, 0), byModule, limitBytes: LIMIT_BYTES, warnBytes: WARN_BYTES };
}

function encodeCursor(row: { createdAt: number; id: string }): string {
  return btoa(`${row.createdAt}:${row.id}`).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeCursor(cursor: string): { createdAt: number; id: string } {
  try {
    const text = atob(cursor.replace(/-/g, "+").replace(/_/g, "/"));
    const at = text.indexOf(":");
    const createdAt = Number(text.slice(0, at));
    const id = text.slice(at + 1);
    if (at > 0 && Number.isFinite(createdAt) && id) return { createdAt, id };
  } catch {
    // falls through to the error below
  }
  return invalid("That page link is not valid. Start the list again.", { cursor: "Start the list again." });
}

/** `col in (select value from json_each(?))`: one bound parameter however many ids, because D1 allows only 100 per query. */
const inIds = (ids: string[]) => sql`(select value from json_each(${JSON.stringify(ids)}))`;

interface LibraryInfo {
  documentId: string;
  title: string;
  categoryId: string;
  category: string;
  scope: "solutions" | "lab" | null;
  version: number;
  project: string | null;
}

/** Library facts for a page of files: the link, document, category and project in one join. */
async function libraryInfo(db: Db, fileIds: string[]): Promise<Map<string, LibraryInfo>> {
  const rows = await db
    .select({
      fileId: schema.libraryDocumentFiles.fileId,
      version: schema.libraryDocumentFiles.version,
      documentId: schema.libraryDocuments.id,
      title: schema.libraryDocuments.title,
      scope: schema.libraryDocuments.entityScope,
      categoryId: schema.libraryDocuments.categoryId,
      category: schema.libraryCategories.name,
      project: schema.projects.name,
    })
    .from(schema.libraryDocumentFiles)
    .innerJoin(schema.libraryDocuments, eq(schema.libraryDocuments.id, schema.libraryDocumentFiles.documentId))
    .leftJoin(schema.libraryCategories, eq(schema.libraryCategories.id, schema.libraryDocuments.categoryId))
    .leftJoin(schema.projects, eq(schema.projects.id, schema.libraryDocuments.projectId))
    .where(sql`${schema.libraryDocumentFiles.fileId} in ${inIds(fileIds)}`)
    .all();
  return new Map(rows.map((r) => [r.fileId, { ...r, category: r.category ?? "Uncategorised" }]));
}

const clashKey = (scope: string | null, categoryId: string, title: string) => `${scope ?? ""}\u0000${categoryId}\u0000${title.toLowerCase()}`;

/**
 * Titles used by more than one library document (archived ones included, their files are exported too)
 * in the same entity and category. Only titles on this page are checked.
 */
async function clashingTitles(db: Db, infos: LibraryInfo[]): Promise<Set<string>> {
  const titles = [...new Set(infos.map((i) => i.title.toLowerCase()))];
  if (!titles.length) return new Set();
  const docs = schema.libraryDocuments;
  const rows = await db
    .select({ scope: docs.entityScope, categoryId: docs.categoryId, title: sql<string>`lower(${docs.title})` })
    .from(docs)
    .where(sql`lower(${docs.title}) in ${inIds(titles)}`)
    .groupBy(docs.entityScope, docs.categoryId, sql`lower(${docs.title})`)
    .having(sql`count(*) > 1`)
    .all();
  return new Set(rows.map((r) => clashKey(r.scope, r.categoryId, r.title)));
}

/** 500 confirmed files, oldest first, with export paths. 3 queries (4 with a library page). */
export async function fileManifest(db: Db, cursor: string | undefined): Promise<FileManifestPage> {
  const after = cursor ? decodeCursor(cursor) : null;
  const where = and(isNotNull(files.confirmedAt), after ? or(gt(files.createdAt, after.createdAt), and(eq(files.createdAt, after.createdAt), gt(files.id, after.id))) : undefined);
  const fetched = await db.select().from(files).where(where).orderBy(asc(files.createdAt), asc(files.id)).limit(MANIFEST_PAGE + 1).all();
  const page = fetched.slice(0, MANIFEST_PAGE);
  const libraryFileIds = page.filter((f) => f.ownerModule === "library").map((f) => f.id);
  const info = libraryFileIds.length ? await libraryInfo(db, libraryFileIds) : new Map<string, LibraryInfo>();
  const clashes = info.size ? await clashingTitles(db, [...info.values()]) : new Set<string>();

  const rows: FileManifestRow[] = page.map((f) => {
    const lib = info.get(f.id);
    const base = {
      id: f.id, filename: f.filename, contentType: f.contentType, sizeBytes: f.sizeBytes, sha256: f.sha256, module: f.ownerModule,
      bucket: f.bucket, r2Key: f.r2Key, createdAt: new Date(f.createdAt).toISOString(), uploadedBy: f.uploadedBy,
    };
    if (!lib) return { ...base, entity: null, project: null, path: otherPath({ ownerModule: f.ownerModule, id: f.id, filename: f.filename, createdAt: f.createdAt }) };
    const entity = entityLabel(lib.scope);
    const disambiguate = clashes.has(clashKey(lib.scope, lib.categoryId, lib.title)) ? lib.documentId.slice(-6) : undefined;
    return { ...base, entity, project: lib.project, path: libraryPath({ entity, category: lib.category, title: lib.title, version: lib.version, filename: f.filename, disambiguate }) };
  });
  const last = page[page.length - 1];
  return { rows, nextCursor: fetched.length > MANIFEST_PAGE && last ? encodeCursor(last) : null };
}

/** Signed download links (`dl=1`) for the confirmed files among `ids`, in request order. One query. */
export async function fileUrls(c: Context<AppEnv>, ids: string[]): Promise<FileUrls> {
  const unique = [...new Set(ids)];
  const found = await c.var.db.select({ id: files.id }).from(files).where(and(inArray(files.id, unique), isNotNull(files.confirmedAt))).all();
  const ok = new Set(found.map((f) => f.id));
  const signed = await Promise.all(unique.filter((id) => ok.has(id)).map(async (id) => ({ id, ...(await downloadUrl(c, id)) })));
  const expiresAt = signed.map((s) => s.expiresAt).sort()[0] ?? new Date().toISOString();
  return { urls: signed.map((s) => ({ id: s.id, url: `${s.url}&dl=1` })), expiresAt };
}
