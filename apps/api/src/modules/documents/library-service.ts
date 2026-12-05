import { schema, type Db } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import type {
  LibraryDocument,
  LibraryDocumentSummary,
  LibraryExpiryStatus,
  LibraryHistoryEntry,
  LibraryListQuery,
  LibraryPage,
  LibraryVersion,
} from "@big-brain/types";
import { and, desc, eq, inArray, isNotNull, isNull, lt, or, sql, type SQL } from "drizzle-orm";
import { invalid, notFound } from "../../common/errors";
import { likeAny } from "../../common/like";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { memberProjectIds, memberVisible } from "./library-access";

// Reads for the library: list, detail and the lookups they share. Writes are in library-mutations.ts.

export const PAGE_SIZE = 50;
const DAY_MS = 86_400_000;
const docs = schema.libraryDocuments;
export type LibraryRow = typeof docs.$inferSelect;

export function expiryOf(expiresOn: string | null, now = Date.now()): { daysToExpiry: number | null; expiryStatus: LibraryExpiryStatus } {
  if (!expiresOn) return { daysToExpiry: null, expiryStatus: "none" };
  const days = Math.round((Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${dhakaDayKey(now)}T00:00:00Z`)) / DAY_MS);
  return { daysToExpiry: days, expiryStatus: days < 0 ? "expired" : days <= 30 ? "soon" : "ok" };
}

function encodeCursor(row: Pick<LibraryRow, "updatedAt" | "id">): string {
  return btoa(`${row.updatedAt}:${row.id}`).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeCursor(cursor: string): { updatedAt: number; id: string } {
  try {
    const text = atob(cursor.replace(/-/g, "+").replace(/_/g, "/"));
    const at = text.indexOf(":");
    const updatedAt = Number(text.slice(0, at));
    const id = text.slice(at + 1);
    if (at > 0 && Number.isFinite(updatedAt) && id) return { updatedAt, id };
  } catch {
    // falls through to the error below
  }
  return invalid("That page link is not valid. Reload the list.", { cursor: "Reload the list to start again." });
}

/** Filters for the list. `viewerProjectIds` is set for a Member and limits the rows to what they may see. */
function listWhere(query: LibraryListQuery, viewerProjectIds: string[] | null, now: number): SQL[] {
  const where: SQL[] = [];
  if (viewerProjectIds) where.push(memberVisible(viewerProjectIds), ...(query.archived ? [sql`0`] : []));
  else where.push(query.archived ? isNotNull(docs.archivedAt) : isNull(docs.archivedAt));
  if (query.q) where.push(likeAny(query.q, docs.title, docs.counterparty, docs.notes, docs.tags));
  if (query.category) where.push(eq(docs.categoryId, query.category));
  if (query.entity === "both") where.push(isNull(docs.entityScope));
  else if (query.entity) where.push(or(eq(docs.entityScope, query.entity), isNull(docs.entityScope)) as SQL);
  if (query.project) where.push(eq(docs.projectId, query.project));
  if (query.tag) where.push(sql`exists (select 1 from json_each(${docs.tags}) where lower(value) = ${query.tag.toLowerCase()})`);
  if (query.expiring) {
    where.push(sql`${docs.expiresOn} >= ${dhakaDayKey(now)}`, sql`${docs.expiresOn} <= ${dhakaDayKey(now + query.expiring * DAY_MS)}`);
  }
  return where;
}

/** Everything a row of the list needs, fetched for the whole page in a few IN queries. */
async function loadLookups(db: Db, origin: string, rows: LibraryRow[], withUploaders: string[] = []) {
  const ids = rows.map((r) => r.id);
  const categoryIds = [...new Set(rows.map((r) => r.categoryId))];
  const projectIds = [...new Set(rows.map((r) => r.projectId).filter((v): v is string => !!v))];
  const oppIds = [...new Set(rows.map((r) => r.opportunityId).filter((v): v is string => !!v))];
  const [categories, projects, opportunities, versionRows] = await Promise.all([
    categoryIds.length ? db.select({ id: schema.libraryCategories.id, name: schema.libraryCategories.name }).from(schema.libraryCategories).where(inArray(schema.libraryCategories.id, categoryIds)).all() : [],
    projectIds.length ? db.select({ id: schema.projects.id, name: schema.projects.name }).from(schema.projects).where(inArray(schema.projects.id, projectIds)).all() : [],
    oppIds.length ? db.select({ id: schema.fundOpportunities.id, title: schema.fundOpportunities.title }).from(schema.fundOpportunities).where(inArray(schema.fundOpportunities.id, oppIds)).all() : [],
    ids.length
      ? db
          .select({ v: schema.libraryDocumentFiles, f: schema.files })
          .from(schema.libraryDocumentFiles)
          .innerJoin(schema.files, eq(schema.files.id, schema.libraryDocumentFiles.fileId))
          .where(inArray(schema.libraryDocumentFiles.documentId, ids))
          .orderBy(desc(schema.libraryDocumentFiles.version))
          .all()
      : [],
  ]);
  const people = await loadPersonRefs(db, origin, [...versionRows.map((r) => r.v.uploadedBy), ...withUploaders]);
  return { categories: new Map(categories.map((c) => [c.id, c])), projects: new Map(projects.map((p) => [p.id, p])), opportunities: new Map(opportunities.map((o) => [o.id, o])), versionRows, people };
}

type Lookups = Awaited<ReturnType<typeof loadLookups>>;

function toVersion(r: Lookups["versionRows"][number], people: Lookups["people"]): LibraryVersion {
  return {
    id: r.v.id,
    fileId: r.v.fileId,
    version: r.v.version,
    fileName: r.f.filename,
    contentType: r.f.contentType,
    size: r.f.sizeBytes,
    note: r.v.note,
    uploadedBy: refOrPlaceholder(people, r.v.uploadedBy),
    uploadedAt: new Date(r.v.uploadedAt).toISOString(),
  };
}

function toSummary(row: LibraryRow, l: Lookups, now: number): LibraryDocumentSummary {
  const versions = l.versionRows.filter((r) => r.v.documentId === row.id).map((r) => toVersion(r, l.people));
  const project = row.projectId ? l.projects.get(row.projectId) : undefined;
  const opportunity = row.opportunityId ? l.opportunities.get(row.opportunityId) : undefined;
  return {
    id: row.id,
    title: row.title,
    category: { id: row.categoryId, name: l.categories.get(row.categoryId)?.name ?? "Unknown" },
    entityScope: row.entityScope,
    counterparty: row.counterparty,
    project: row.projectId ? { id: row.projectId, name: project?.name ?? "Unknown project" } : null,
    opportunity: row.opportunityId ? { id: row.opportunityId, title: opportunity?.title ?? "Unknown opportunity" } : null,
    signedOn: row.signedOn,
    expiresOn: row.expiresOn,
    ...expiryOf(row.expiresOn, now),
    tags: row.tags,
    confidential: row.confidential,
    current: versions[0] ?? null,
    versionCount: versions.length,
    updatedAt: new Date(row.updatedAt).toISOString(),
    archivedAt: row.archivedAt === null ? null : new Date(row.archivedAt).toISOString(),
  };
}

export async function summariesOf(db: Db, origin: string, rows: LibraryRow[]): Promise<LibraryDocumentSummary[]> {
  const lookups = await loadLookups(db, origin, rows);
  const now = Date.now();
  return rows.map((r) => toSummary(r, lookups, now));
}

export async function listLibrary(db: Db, origin: string, viewer: { id: string; admin: boolean }, query: LibraryListQuery): Promise<LibraryPage> {
  const now = Date.now();
  const where = listWhere(query, viewer.admin ? null : await memberProjectIds(db, viewer.id), now);
  if (query.cursor) {
    const c = decodeCursor(query.cursor);
    where.push(or(lt(docs.updatedAt, c.updatedAt), and(eq(docs.updatedAt, c.updatedAt), lt(docs.id, c.id))) as SQL);
  }
  const rows = await db.select().from(docs).where(and(...where)).orderBy(desc(docs.updatedAt), desc(docs.id)).limit(PAGE_SIZE + 1).all();
  const page = rows.slice(0, PAGE_SIZE);
  const last = page[page.length - 1];
  return { items: await summariesOf(db, origin, page), nextCursor: rows.length > PAGE_SIZE && last ? encodeCursor(last) : null };
}

export async function findLibraryRow(db: Db, id: string): Promise<LibraryRow | undefined> {
  return db.select().from(docs).where(eq(docs.id, id)).get();
}

/** The row, or 404 when it does not exist or the viewer may not see it. Callers check visibility first. */
export async function requireLibraryRow(db: Db, id: string): Promise<LibraryRow> {
  const row = await findLibraryRow(db, id);
  if (!row) notFound("That document");
  return row;
}

export async function libraryDetail(db: Db, origin: string, row: LibraryRow): Promise<LibraryDocument> {
  const historyRows = await db.select().from(schema.libraryDocumentHistory).where(eq(schema.libraryDocumentHistory.documentId, row.id)).orderBy(desc(schema.libraryDocumentHistory.changedAt), desc(schema.libraryDocumentHistory.id)).all();
  const lookups = await loadLookups(db, origin, [row], [row.createdBy, ...(row.archivedBy ? [row.archivedBy] : []), ...historyRows.map((h) => h.changedBy)]);
  const summary = toSummary(row, lookups, Date.now());
  const history: LibraryHistoryEntry[] = historyRows.map((h) => ({
    id: h.id,
    action: h.action,
    oldValue: h.oldValue ?? null,
    newValue: h.newValue ?? null,
    by: refOrPlaceholder(lookups.people, h.changedBy),
    at: new Date(h.changedAt).toISOString(),
  }));
  return {
    ...summary,
    notes: row.notes,
    versions: lookups.versionRows.map((r) => toVersion(r, lookups.people)),
    history,
    createdBy: refOrPlaceholder(lookups.people, row.createdBy),
    createdAt: new Date(row.createdAt).toISOString(),
    archivedBy: row.archivedBy ? refOrPlaceholder(lookups.people, row.archivedBy) : null,
  };
}

