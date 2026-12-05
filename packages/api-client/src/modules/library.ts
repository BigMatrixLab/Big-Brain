import type {
  AddLibraryVersionInput,
  CreateLibraryDocumentInput,
  LibraryAccess,
  LibraryCategory,
  LibraryDocument,
  LibraryListQuery,
  LibraryPage,
  UpdateLibraryCategoryBody,
  UpdateLibraryDocumentBody,
} from "@big-brain/types";
import type {
  LibraryDocumentFields,
  LibraryDocumentSummary,
  LibraryExpiryStatus,
  LibraryHistoryAction,
  LibraryVersion,
} from "@big-brain/types";
import {
  addLibraryVersionBody,
  createLibraryCategoryBody,
  createLibraryDocumentBody,
  libraryListQuery,
  updateLibraryCategoryBody,
  updateLibraryDocumentBody,
  // Relative until @big-brain/validation is a dependency of this package.
} from "../../../validation/src/library";
import { dhakaDayKey } from "@big-brain/shared";
import type { Http } from "../http";
import { qs } from "../http";
import { uploadFile } from "../files";
import { blobUrl, rememberBlob } from "../mock/blobs";
import { FIXTURE_NOW, personRef, projectSeeds } from "../mock/fixtures";
import { conflict, hasLevel, invalid, mockList, mockRead, mockWrite, newId, notFound, nowIso, requireLevel, viewer } from "../mock/transport";
import { createOpportunities } from "./fund-tracker";
import { createLibraryCategories, createLibraryRows, LIBRARY_TODAY, type LibraryRow } from "./library-fixtures";


/** Document Hub library (docs/07-api/README.md, "Library"). */
export interface LibraryApi {
  /** What the signed-in person may do; drives the "Library" nav entry. */
  access(): Promise<LibraryAccess>;
  /** 50 per page, newest change first. Members get only documents they may see. */
  list(query?: LibraryListQuery): Promise<LibraryPage>;
  /** One document with versions and history. Opening a confidential one is audited. */
  get(id: string): Promise<LibraryDocument>;
  /** Uploads the file (ownerModule "library"), then creates the document. Admin and Superadmin. */
  create(input: CreateLibraryDocumentInput): Promise<LibraryDocument>;
  update(id: string, input: UpdateLibraryDocumentBody): Promise<LibraryDocument>;
  /** Uploads the file, then adds it as the next version. */
  addVersion(id: string, input: AddLibraryVersionInput): Promise<LibraryDocument>;
  archive(id: string): Promise<LibraryDocument>;
  restore(id: string): Promise<LibraryDocument>;
  /** A short-lived link to one version's file. Viewing a confidential document is audited. */
  fileUrl(id: string, versionId: string): Promise<string>;
  /** All categories, retired ones included, by position. */
  categories(): Promise<LibraryCategory[]>;
  createCategory(name: string): Promise<LibraryCategory>;
  updateCategory(id: string, input: UpdateLibraryCategoryBody): Promise<LibraryCategory>;
}


const MAX_FILE_BYTES = 25 * 1024 * 1024;
const PAGE_SIZE = 50;
const DAY_MS = 86_400_000;

// ---------- HTTP ----------

const enc = encodeURIComponent;

export function httpLibraryApi(http: Http): LibraryApi {
  const upload = (file: Blob, fileName: string) => uploadFile(http, file, { name: fileName, ownerModule: "library" });
  return {
    access: () => http.get("/v1/library/access"),
    list: (query = {}) =>
      http.get(
        `/v1/library${qs({
          q: query.q,
          category: query.category,
          entity: query.entity,
          project: query.project,
          tag: query.tag,
          expiring: query.expiring === undefined ? undefined : String(query.expiring),
          archived: query.archived === undefined ? undefined : String(query.archived),
          cursor: query.cursor,
        })}`,
      ),
    get: (id) => http.get(`/v1/library/${enc(id)}`),
    create: async ({ file, fileName, ...fields }) => {
      const fileId = await upload(file, fileName);
      return http.post("/v1/library", { ...fields, fileId });
    },
    update: (id, input) => http.patch(`/v1/library/${enc(id)}`, input),
    addVersion: async (id, { file, fileName, note }) => {
      const fileId = await upload(file, fileName);
      return http.post(`/v1/library/${enc(id)}/versions`, { fileId, note });
    },
    archive: (id) => http.post(`/v1/library/${enc(id)}/archive`),
    restore: (id) => http.post(`/v1/library/${enc(id)}/restore`),
    fileUrl: async (id, versionId) => (await http.get<{ url: string }>(`/v1/library/${enc(id)}/versions/${enc(versionId)}/url`)).url,
    categories: () => http.get("/v1/library/categories"),
    createCategory: (name) => http.post("/v1/library/categories", { name }),
    updateCategory: (id, input) => http.patch(`/v1/library/categories/${enc(id)}`, input),
  };
}

// ---------- Mock ----------

interface Store {
  categories: LibraryCategory[];
  rows: LibraryRow[];
}

let store: Store | null = null;

function db(): Store {
  store ??= { categories: createLibraryCategories(), rows: createLibraryRows() };
  return store;
}

/** Puts the mock library back to its fixtures. For tests. */
export function resetMockLibrary(): void {
  store = null;
}

function parse<T>(result: { success: true; data: T } | { success: false; error: { issues: { message: string }[] } }): T {
  if (!result.success) invalid(result.error.issues[0]?.message ?? "Check the fields and try again.");
  return result.data;
}

function dayNumber(day: string): number {
  return Math.round(Date.parse(`${day}T00:00:00Z`) / DAY_MS);
}

function expiry(expiresOn: string | null): { daysToExpiry: number | null; expiryStatus: LibraryExpiryStatus } {
  if (!expiresOn) return { daysToExpiry: null, expiryStatus: "none" };
  const days = dayNumber(expiresOn) - dayNumber(dhakaDayKey(FIXTURE_NOW));
  return { daysToExpiry: days, expiryStatus: days < 0 ? "expired" : days <= 30 ? "soon" : "ok" };
}

function mayView(row: LibraryRow): boolean {
  if (hasLevel("admin")) return true;
  if (row.archivedAt || row.confidential || !row.projectId) return false;
  return (projectSeeds.find((p) => p.id === row.projectId)?.memberIds as readonly string[] | undefined)?.includes(viewer().id) ?? false;
}

function summary(row: LibraryRow): LibraryDocumentSummary {
  const category = db().categories.find((c) => c.id === row.categoryId);
  const project = row.projectId ? projectSeeds.find((p) => p.id === row.projectId) : undefined;
  const opportunity = row.opportunityId ? createOpportunities().find((o) => o.id === row.opportunityId) : undefined;
  return {
    id: row.id,
    title: row.title,
    category: { id: row.categoryId, name: category?.name ?? "Other" },
    entityScope: row.entityScope,
    counterparty: row.counterparty,
    project: project ? { id: project.id, name: project.name } : null,
    opportunity: opportunity ? { id: opportunity.id, title: opportunity.title } : null,
    signedOn: row.signedOn,
    expiresOn: row.expiresOn,
    ...expiry(row.expiresOn),
    tags: row.tags,
    confidential: row.confidential,
    current: row.versions[0] ?? null,
    versionCount: row.versions.length,
    updatedAt: row.updatedAt,
    archivedAt: row.archivedAt,
  };
}

function detail(row: LibraryRow): LibraryDocument {
  return { ...summary(row), notes: row.notes, versions: row.versions, history: row.history, createdBy: row.createdBy, createdAt: row.createdAt, archivedBy: row.archivedBy };
}

function visibleRow(id: string): LibraryRow {
  const row = db().rows.find((r) => r.id === id);
  if (!row || !mayView(row)) notFound("That document");
  return row;
}

function manageRow(id: string): LibraryRow {
  requireLevel("admin", "Only Admins and Superadmins can change the library.");
  return db().rows.find((r) => r.id === id) ?? notFound("That document");
}

function record(row: LibraryRow, action: LibraryHistoryAction, oldValue: Record<string, unknown> | null, newValue: Record<string, unknown> | null): void {
  const at = nowIso();
  row.history.unshift({ id: newId("lhist"), action, oldValue, newValue, by: personRef(viewer().id), at });
  row.updatedAt = at;
}

function checkFile(file: Blob): void {
  if (file.size > MAX_FILE_BYTES) invalid("Choose a file of 25 MB or less.");
}

function checkLinks(fields: { categoryId?: string; projectId?: string | null; opportunityId?: string | null }, previousCategoryId?: string): void {
  if (fields.categoryId !== undefined) {
    const category = db().categories.find((c) => c.id === fields.categoryId) ?? invalid("Choose a category from the list.");
    if (category.retired && category.id !== previousCategoryId) invalid("That category is retired. Choose another one.");
  }
  if (fields.projectId && !projectSeeds.some((p) => p.id === fields.projectId)) invalid("Choose a project from the list.");
  if (fields.opportunityId && !createOpportunities().some((o) => o.id === fields.opportunityId)) invalid("Choose a funding call from the list.");
}

function toRow(f: ReturnType<typeof createParsed>): Omit<LibraryRow, "id" | "versions" | "history" | "createdBy" | "createdAt" | "updatedAt" | "archivedAt" | "archivedBy"> {
  return {
    title: f.title,
    categoryId: f.categoryId,
    entityScope: f.entityScope,
    counterparty: f.counterparty ?? null,
    projectId: f.projectId ?? null,
    opportunityId: f.opportunityId ?? null,
    signedOn: f.signedOn ?? null,
    expiresOn: f.expiresOn ?? null,
    tags: f.tags ?? [],
    notes: f.notes ?? null,
    confidential: f.confidential ?? false,
  };
}
const createParsed = (body: unknown) => parse(createLibraryDocumentBody.safeParse(body));

function newVersion(row: LibraryRow, file: Blob, fileName: string, note: string | null): LibraryVersion {
  const fileId = rememberBlob(file);
  const version: LibraryVersion = {
    id: newId("lver"),
    fileId,
    version: (row.versions[0]?.version ?? 0) + 1,
    fileName,
    contentType: file.type || "application/octet-stream",
    size: file.size,
    note,
    uploadedBy: personRef(viewer().id),
    uploadedAt: nowIso(),
  };
  row.versions.unshift(version);
  return version;
}

function matches(row: LibraryRow, q: ReturnType<typeof parseQuery>): boolean {
  if (q.category && row.categoryId !== q.category) return false;
  if (q.entity === "both" && row.entityScope !== null) return false;
  if ((q.entity === "solutions" || q.entity === "lab") && row.entityScope !== null && row.entityScope !== q.entity) return false;
  if (q.project && row.projectId !== q.project) return false;
  if (q.tag && !row.tags.some((t) => t.toLowerCase() === q.tag?.toLowerCase())) return false;
  if (q.expiring) {
    const { daysToExpiry } = expiry(row.expiresOn);
    if (daysToExpiry === null || daysToExpiry < 0 || daysToExpiry > q.expiring) return false;
  }
  if (q.q) {
    const needle = q.q.toLowerCase();
    const hay = [row.title, row.counterparty ?? "", row.notes ?? "", ...row.tags];
    if (!hay.some((h) => h.toLowerCase().includes(needle))) return false;
  }
  return true;
}
const parseQuery = (query: LibraryListQuery) =>
  parse(
    libraryListQuery.safeParse({
      ...query,
      expiring: query.expiring === undefined ? undefined : String(query.expiring),
      archived: query.archived === undefined ? undefined : String(query.archived),
    }),
  );

function pageOf(rows: LibraryRow[], cursor: string | undefined): LibraryPage {
  const offset = cursor === undefined ? 0 : Number(cursor);
  if (!Number.isInteger(offset) || offset < 0) invalid("That page link is not valid. Reload the list.");
  const items = rows.slice(offset, offset + PAGE_SIZE).map(summary);
  return { items, nextCursor: offset + PAGE_SIZE < rows.length ? String(offset + PAGE_SIZE) : null };
}

function changedFields(row: LibraryRow, patch: Partial<LibraryDocumentFields>): { before: Record<string, unknown>; after: Record<string, unknown> } {
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const current = (row as unknown as Record<string, unknown>)[key];
    if (JSON.stringify(current) === JSON.stringify(value)) continue;
    before[key] = current;
    after[key] = value;
    (row as unknown as Record<string, unknown>)[key] = value;
  }
  return { before, after };
}

function categoryNameTaken(name: string, exceptId?: string): boolean {
  return db().categories.some((c) => c.id !== exceptId && c.name.toLowerCase() === name.toLowerCase());
}

export function mockLibraryApi(): LibraryApi {
  return {
    access: () =>
      mockRead(() => ({ canManage: hasLevel("admin"), canView: hasLevel("admin") || db().rows.some(mayView) })),

    list: (query = {}) =>
      mockList(
        () => {
          const q = parseQuery(query);
          const rows = db()
            .rows.filter((r) => mayView(r) && (q.archived ? r.archivedAt !== null : r.archivedAt === null) && matches(r, q))
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
          return pageOf(rows, q.cursor);
        },
        () => ({ items: [], nextCursor: null }),
      ),

    get: (id) => mockRead(() => detail(visibleRow(id))),

    create: (input) =>
      mockWrite(() => {
        requireLevel("admin", "Only Admins and Superadmins can add library documents.");
        const { file, fileName, ...fields } = input;
        checkFile(file);
        const parsed = createParsed({ ...fields, fileId: "pending" });
        checkLinks(parsed);
        const at = nowIso();
        const row: LibraryRow = {
          id: newId("lib"),
          ...toRow(parsed),
          versions: [],
          history: [],
          createdBy: personRef(viewer().id),
          createdAt: at,
          updatedAt: at,
          archivedAt: null,
          archivedBy: null,
        };
        newVersion(row, file, fileName, parsed.versionNote ?? null);
        record(row, "created", null, null);
        db().rows.unshift(row);
        return detail(row);
      }),

    update: (id, input) =>
      mockWrite(() => {
        const row = manageRow(id);
        const parsed = parse(updateLibraryDocumentBody.safeParse(input));
        checkLinks(parsed, row.categoryId);
        const merged = { signedOn: parsed.signedOn === undefined ? row.signedOn : parsed.signedOn, expiresOn: parsed.expiresOn === undefined ? row.expiresOn : parsed.expiresOn };
        if (merged.signedOn && merged.expiresOn && merged.expiresOn < merged.signedOn) invalid("Pick an expiry date on or after the signed date.");
        const { before, after } = changedFields(row, parsed);
        if (Object.keys(after).length > 0) record(row, "edited", before, after);
        return detail(row);
      }),

    addVersion: (id, input) =>
      mockWrite(() => {
        const row = manageRow(id);
        checkFile(input.file);
        const parsed = parse(addLibraryVersionBody.safeParse({ fileId: "pending", note: input.note }));
        const version = newVersion(row, input.file, input.fileName, parsed.note ?? null);
        record(row, "version_added", null, { version: version.version });
        return detail(row);
      }),

    archive: (id) =>
      mockWrite(() => {
        const row = manageRow(id);
        if (row.archivedAt) conflict("This document is already archived.");
        record(row, "archived", null, null);
        row.archivedAt = row.updatedAt;
        row.archivedBy = personRef(viewer().id);
        return detail(row);
      }),

    restore: (id) =>
      mockWrite(() => {
        const row = manageRow(id);
        if (!row.archivedAt) conflict("This document is not archived.");
        record(row, "restored", null, null);
        row.archivedAt = null;
        row.archivedBy = null;
        return detail(row);
      }),

    fileUrl: (id, versionId) =>
      mockRead(() => {
        const row = visibleRow(id);
        const version = row.versions.find((v) => v.id === versionId) ?? notFound("That version");
        return blobUrl(version.fileId);
      }),

    categories: () => mockList(() => [...db().categories].sort((a, b) => a.position - b.position), () => []),

    createCategory: (name) =>
      mockWrite(() => {
        requireLevel("admin", "Only Admins and Superadmins can change categories.");
        const parsed = parse(createLibraryCategoryBody.safeParse({ name }));
        if (categoryNameTaken(parsed.name)) conflict("A category with that name already exists.");
        const category: LibraryCategory = { id: newId("lcat"), name: parsed.name, position: Math.max(-1, ...db().categories.map((c) => c.position)) + 1, retired: false };
        db().categories.push(category);
        return category;
      }),

    updateCategory: (id, input) =>
      mockWrite(() => {
        requireLevel("admin", "Only Admins and Superadmins can change categories.");
        const category = db().categories.find((c) => c.id === id) ?? notFound("That category");
        const parsed = parse(updateLibraryCategoryBody.safeParse(input));
        if (parsed.name !== undefined) {
          if (categoryNameTaken(parsed.name, id)) conflict("A category with that name already exists.");
          category.name = parsed.name;
        }
        if (parsed.position !== undefined) category.position = parsed.position;
        if (parsed.retired !== undefined) category.retired = parsed.retired;
        return category;
      }),
  };
}
