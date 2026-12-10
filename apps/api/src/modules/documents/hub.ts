import { schema, type Db } from "@big-brain/db";
import type {
  DocumentCategory,
  FileChange,
  HubBulkInput,
  HubBulkResult,
  HubEntity,
  HubFile,
  HubHistoryEntry,
  HubItem,
  HubItemKind,
  HubItemPatch,
  HubLink,
  LibraryItem,
  LibraryItemInput,
  PersonRef,
} from "@big-brain/types";
import {
  CHANGE_NOTICE_DAYS,
  DEFAULT_CATEGORIES,
  DEFAULT_UPLOAD_CATEGORY,
  categoryPath,
  defaultIssuedCategory,
  normalizeTags,
} from "@big-brain/api-client/modules/documents-hub";
import { and, asc, desc, eq, gte, inArray, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { auditInsert } from "../../common/audit";
import { forbidden, invalid, notFound } from "../../common/errors";
import { isSuperadmin } from "../../common/permissions";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { pendingDeletionsByItem } from "./library-deletion";
import { toRecords } from "./service";

/*
 * The organised Document Hub (docs/07-api/README.md, "Document Hub"): categories, tags, organisation
 * files, and one list over issued letters, people's files and organisation files. Filtering, sorting,
 * paging and counts are the shared functions in api-client/modules/documents-hub, so the mock agrees.
 * Confidential organisation files never leave this module for anyone but a Superadmin.
 */

type Batch = BatchItem<"sqlite">;
const iso = (ms: number) => new Date(ms).toISOString();

// ---------- Categories ----------

/** Every category in order. The defaults are inserted the first time (the migration also seeds them). */
export async function loadCategories(db: Db): Promise<DocumentCategory[]> {
  let rows = await db.select().from(schema.documentCategories).orderBy(asc(schema.documentCategories.position), asc(schema.documentCategories.name)).all();
  if (rows.length === 0) {
    const now = Date.now();
    await db
      .insert(schema.documentCategories)
      .values(DEFAULT_CATEGORIES.map((c) => ({ id: c.id, name: c.name, parentId: null, position: c.position, createdAt: now })))
      .onConflictDoNothing();
    rows = await db.select().from(schema.documentCategories).orderBy(asc(schema.documentCategories.position)).all();
  }
  return rows.map((r) => ({ id: r.id, name: r.name, parentId: r.parentId, position: r.position, retired: r.retiredAt !== null }));
}

function liveCategory(categories: DocumentCategory[], id: string, current?: string): DocumentCategory {
  const cat = categories.find((c) => c.id === id);
  if (!cat) notFound("That category");
  if (cat.retired && cat.id !== current) invalid("That category is retired. Choose another one.");
  return cat;
}

export async function createCategory(db: Db, input: { name: string; parentId?: string | null }): Promise<DocumentCategory> {
  const categories = await loadCategories(db);
  const name = input.name.trim();
  if (input.parentId) {
    const parent = liveCategory(categories, input.parentId);
    if (parent.parentId) invalid("Sub-categories go one level deep. Choose a top-level category.");
  }
  if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase() && (c.parentId ?? null) === (input.parentId ?? null))) {
    invalid("A category with that name already exists here.", { name: "taken" });
  }
  const siblings = categories.filter((c) => (c.parentId ?? null) === (input.parentId ?? null));
  const now = Date.now();
  const id = newId("cat", now);
  const position = siblings.reduce((max, c) => Math.max(max, c.position + 1), 0);
  await db.insert(schema.documentCategories).values({ id, name, parentId: input.parentId ?? null, position, createdAt: now });
  return { id, name, parentId: input.parentId ?? null, position, retired: false };
}

export async function updateCategory(db: Db, id: string, patch: { name?: string; position?: number; retired?: boolean }): Promise<DocumentCategory> {
  const categories = await loadCategories(db);
  const cat = categories.find((c) => c.id === id) ?? notFound("That category");
  const name = patch.name?.trim();
  if (name && categories.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase() && c.parentId === cat.parentId)) {
    invalid("A category with that name already exists here.", { name: "taken" });
  }
  await db
    .update(schema.documentCategories)
    .set({
      ...(name ? { name } : {}),
      ...(patch.position !== undefined ? { position: patch.position } : {}),
      ...(patch.retired !== undefined ? { retiredAt: patch.retired ? Date.now() : null } : {}),
    })
    .where(eq(schema.documentCategories.id, id));
  return { ...cat, name: name ?? cat.name, position: patch.position ?? cat.position, retired: patch.retired ?? cat.retired };
}

// ---------- Reading every Hub item ----------

interface LoadOptions {
  /** Only this kind and id: one item, for the detail sheet and writes. */
  only?: { kind: HubItemKind; id: string };
  /** Only these kinds. */
  kinds?: HubItemKind[];
}

async function linkNames(db: Db, projectIds: string[], opportunityIds: string[]) {
  const [projects, opps] = await Promise.all([
    projectIds.length ? db.select({ id: schema.projects.id, name: schema.projects.name }).from(schema.projects).where(inArray(schema.projects.id, projectIds)).all() : [],
    opportunityIds.length
      ? db.select({ id: schema.fundOpportunities.id, name: schema.fundOpportunities.title }).from(schema.fundOpportunities).where(inArray(schema.fundOpportunities.id, opportunityIds)).all()
      : [],
  ]);
  const map = new Map<string, string>([...projects, ...opps].map((r) => [r.id, r.name]));
  return (id: string | null): HubLink | null => (id ? { id, name: map.get(id) ?? id } : null);
}

function fileOf(f: typeof schema.files.$inferSelect, version: number, uploadedAt: number, by: PersonRef): HubFile {
  return { id: f.id, fileName: f.filename, size: f.sizeBytes, mimeType: f.contentType, version, uploadedAt: iso(uploadedAt), uploadedBy: by };
}

/**
 * Every Hub item the viewer may see (confidential ones for Superadmins only), or just one with `only`.
 * About ten queries however many items. The Hub is a few thousand rows at most, so lists filter in memory.
 */
export async function loadHubItems(db: Db, origin: string, viewer: Viewer, options: LoadOptions = {}): Promise<HubItem[]> {
  const { only, kinds } = options;
  const want = (kind: HubItemKind) => (!only || only.kind === kind) && (!kinds || kinds.includes(kind));
  const superadmin = isSuperadmin(viewer);

  const [docRows, uploadRows, libraryRows, tagRows] = await Promise.all([
    want("issued")
      ? db
          .select()
          .from(schema.documents)
          .where(and(isNull(schema.documents.deletedAt), ...(only ? [eq(schema.documents.id, only.id)] : [])))
          .all()
      : [],
    want("upload")
      ? db
          .select({ p: schema.personFiles, f: schema.files })
          .from(schema.personFiles)
          .innerJoin(schema.files, eq(schema.files.id, schema.personFiles.fileId))
          .where(and(isNull(schema.personFiles.deletedAt), ...(only ? [eq(schema.personFiles.id, only.id)] : [])))
          .all()
      : [],
    want("library")
      ? db
          .select()
          .from(schema.libraryItems)
          .where(and(isNull(schema.libraryItems.deletedAt), ...(superadmin ? [] : [eq(schema.libraryItems.confidential, false)]), ...(only ? [eq(schema.libraryItems.id, only.id)] : [])))
          .all()
      : [],
    db
      .select()
      .from(schema.documentTagLinks)
      .where(only ? and(eq(schema.documentTagLinks.itemKind, only.kind), eq(schema.documentTagLinks.itemId, only.id)) : undefined)
      .all(),
  ]);

  // The latest file of each organisation file.
  const libraryIds = libraryRows.map((r) => r.id);
  const libraryFiles = libraryIds.length
    ? await db
        .select({ l: schema.libraryFiles, f: schema.files })
        .from(schema.libraryFiles)
        .innerJoin(schema.files, eq(schema.files.id, schema.libraryFiles.fileId))
        .where(inArray(schema.libraryFiles.itemId, libraryIds))
        .orderBy(desc(schema.libraryFiles.version))
        .all()
    : [];

  // Deletions waiting for a second Superadmin, shown on the file for Superadmins.
  const deletions = superadmin ? await pendingDeletionsByItem(db, origin, libraryIds) : new Map();
  const records = await toRecords(db, origin, docRows);
  const personIds = [
    ...uploadRows.flatMap(({ p }) => [p.userId, p.uploadedBy]),
    ...libraryRows.flatMap((r) => (r.personId ? [r.personId] : [])),
    ...libraryFiles.map(({ l }) => l.uploadedBy),
  ];
  const [refs, link] = await Promise.all([
    loadPersonRefs(db, origin, [...new Set(personIds)]),
    linkNames(
      db,
      [...new Set([...docRows, ...uploadRows.map((u) => u.p), ...libraryRows].flatMap((r) => (r.projectId ? [r.projectId] : [])))],
      [...new Set([...docRows, ...libraryRows].flatMap((r) => (r.opportunityId ? [r.opportunityId] : [])))],
    ),
  ]);
  const tagsOf = new Map<string, string[]>();
  for (const t of tagRows) {
    const key = `${t.itemKind}:${t.itemId}`;
    tagsOf.set(key, [...(tagsOf.get(key) ?? []), t.tag].sort());
  }
  const tags = (kind: HubItemKind, id: string) => tagsOf.get(`${kind}:${id}`) ?? [];

  const items: HubItem[] = [];
  const rowById = new Map(docRows.map((r) => [r.id, r]));
  for (const doc of records) {
    const row = rowById.get(doc.id);
    if (!row) continue;
    items.push({
      kind: "issued",
      id: doc.id,
      title: doc.title,
      categoryId: row.categoryId ?? defaultIssuedCategory(doc.typeId),
      entity: doc.entityId,
      person: doc.person,
      project: link(row.projectId),
      opportunity: link(row.opportunityId),
      // The payee, client or vendor of a document not tied to a person.
      counterparty: row.clientName,
      signedOn: row.issueOn,
      expiresOn: row.expiresOn,
      tags: tags("issued", doc.id),
      notes: row.notes,
      confidential: false,
      archived: false,
      status: doc.status,
      referenceNumber: doc.referenceNumber,
      typeId: doc.typeId,
      file: null,
      date: doc.issuedAt ?? doc.updatedAt,
      updatedAt: doc.updatedAt,
    });
  }
  for (const { p, f } of uploadRows) {
    items.push({
      kind: "upload",
      id: p.id,
      title: p.title,
      categoryId: p.categoryId ?? DEFAULT_UPLOAD_CATEGORY,
      entity: (p.entityId as HubEntity | null) ?? null,
      person: refOrPlaceholder(refs, p.userId),
      project: link(p.projectId),
      opportunity: null,
      counterparty: null,
      signedOn: null,
      expiresOn: p.expiresOn,
      tags: tags("upload", p.id),
      notes: p.notes,
      confidential: false,
      archived: p.archivedAt !== null,
      status: null,
      referenceNumber: null,
      typeId: null,
      file: fileOf(f, 1, p.uploadedAt, refOrPlaceholder(refs, p.uploadedBy)),
      date: iso(p.uploadedAt),
      updatedAt: iso(p.updatedAt ?? p.uploadedAt),
    });
  }
  const latest = new Map<string, HubFile>();
  for (const { l, f } of libraryFiles) if (!latest.has(l.itemId)) latest.set(l.itemId, fileOf(f, l.version, l.uploadedAt, refOrPlaceholder(refs, l.uploadedBy)));
  for (const r of libraryRows) {
    items.push({
      kind: "library",
      id: r.id,
      title: r.title,
      categoryId: r.categoryId,
      entity: r.entity as HubEntity,
      person: r.personId ? refOrPlaceholder(refs, r.personId) : null,
      project: link(r.projectId),
      opportunity: link(r.opportunityId),
      counterparty: r.counterparty,
      signedOn: r.signedOn,
      expiresOn: r.expiresOn,
      tags: tags("library", r.id),
      notes: r.notes,
      confidential: r.confidential,
      archived: r.archivedAt !== null,
      status: null,
      referenceNumber: null,
      typeId: null,
      file: latest.get(r.id) ?? null,
      date: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
      ...(r.confidential ? { deletion: deletions.get(r.id) ?? null } : {}),
    });
  }
  return items;
}

/** One item, or 404 (also for a confidential file and an Admin). */
export async function loadHubItem(db: Db, origin: string, viewer: Viewer, kind: HubItemKind, id: string): Promise<HubItem> {
  const [item] = await loadHubItems(db, origin, viewer, { only: { kind, id } });
  return item ?? notFound("That document");
}

/** An organisation file with every version. Opening a confidential one is audited. */
export async function loadLibraryItem(c: Context<AppEnv>, origin: string, viewer: Viewer, id: string): Promise<LibraryItem> {
  const db = c.var.db;
  const item = await loadHubItem(db, origin, viewer, "library", id);
  const rows = await db
    .select({ l: schema.libraryFiles, f: schema.files })
    .from(schema.libraryFiles)
    .innerJoin(schema.files, eq(schema.files.id, schema.libraryFiles.fileId))
    .where(eq(schema.libraryFiles.itemId, id))
    .orderBy(desc(schema.libraryFiles.version))
    .all();
  const refs = await loadPersonRefs(db, origin, [...new Set(rows.map(({ l }) => l.uploadedBy))]);
  if (item.confidential) {
    await auditInsert(db, c, { actorId: viewer.id, action: "document.viewed", target: { type: "document", id, label: item.title }, details: "Opened a confidential organisation file" });
  }
  return { ...item, kind: "library", files: rows.map(({ l, f }) => fileOf(f, l.version, l.uploadedAt, refOrPlaceholder(refs, l.uploadedBy))) };
}

// ---------- Writes ----------

async function assertLinks(db: Db, patch: { projectId?: string | null; opportunityId?: string | null; personId?: string | null }) {
  const [project, opp, person] = await Promise.all([
    patch.projectId ? db.select({ id: schema.projects.id }).from(schema.projects).where(eq(schema.projects.id, patch.projectId)).get() : true,
    patch.opportunityId ? db.select({ id: schema.fundOpportunities.id }).from(schema.fundOpportunities).where(eq(schema.fundOpportunities.id, patch.opportunityId)).get() : true,
    patch.personId ? db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.id, patch.personId)).get() : true,
  ]);
  if (!project) notFound("That project");
  if (!opp) notFound("That funding call");
  if (!person) notFound("That person");
}

function tagStatements(db: Db, kind: HubItemKind, id: string, next: string[]): Batch[] {
  const out: Batch[] = [db.delete(schema.documentTagLinks).where(and(eq(schema.documentTagLinks.itemKind, kind), eq(schema.documentTagLinks.itemId, id)))];
  if (next.length) out.push(db.insert(schema.documentTagLinks).values(next.map((tag) => ({ itemKind: kind, itemId: id, tag }))).onConflictDoNothing());
  return out;
}

const ISSUED_FIELDS = new Set<keyof HubItemPatch>(["categoryId", "projectId", "opportunityId", "notes", "expiresOn", "tags"]);
const UPLOAD_FIELDS = new Set<keyof HubItemPatch>(["title", "categoryId", "entity", "projectId", "notes", "expiresOn", "tags", "archived"]);

/**
 * The statements for one item's change, checked against the kind and the viewer. Throws on the first
 * rule broken. A Superadmin renaming or moving someone else's own file also writes a change notice.
 */
export function changeStatements(db: Db, viewer: Viewer, item: HubItem, patch: HubItemPatch, categories: DocumentCategory[], now = Date.now()): Batch[] {
  const keys = (Object.keys(patch) as (keyof HubItemPatch)[]).filter((k) => patch[k] !== undefined);
  const allowed = item.kind === "issued" ? ISSUED_FIELDS : item.kind === "upload" ? UPLOAD_FIELDS : null;
  const bad = allowed ? keys.find((k) => !allowed.has(k)) : undefined;
  if (bad) invalid(item.kind === "issued" ? "Issued letters are locked. Only the filing details can change." : "That cannot change on a person's file.", { field: bad });
  if (patch.categoryId !== undefined) liveCategory(categories, patch.categoryId, item.categoryId);
  if (patch.confidential !== undefined && patch.confidential !== item.confidential && !isSuperadmin(viewer)) forbidden("Only a Superadmin can mark a file confidential.");
  if (item.kind === "upload" && patch.entity === "both") invalid("A person's file belongs to Company or Lab, not both.");

  const someoneElses = item.kind === "upload" && item.person?.id !== viewer.id;
  const renamed = patch.title !== undefined && patch.title.trim() !== item.title;
  const moved = patch.categoryId !== undefined && patch.categoryId !== item.categoryId;
  if (someoneElses && (renamed || moved) && !isSuperadmin(viewer)) forbidden("Only a Superadmin can rename or move someone's own file.");

  const out: Batch[] = [];
  const set: Record<string, unknown> = {};
  const assign = (k: keyof HubItemPatch, column: string, value: unknown) => {
    if (patch[k] !== undefined) set[column] = value;
  };
  assign("title", "title", patch.title?.trim());
  assign("categoryId", "categoryId", patch.categoryId);
  assign("entity", item.kind === "upload" ? "entityId" : "entity", patch.entity ?? null);
  assign("personId", "personId", patch.personId ?? null);
  assign("projectId", "projectId", patch.projectId ?? null);
  assign("opportunityId", "opportunityId", patch.opportunityId ?? null);
  assign("counterparty", "counterparty", patch.counterparty?.trim() || null);
  assign("signedOn", "signedOn", patch.signedOn ?? null);
  assign("expiresOn", "expiresOn", patch.expiresOn ?? null);
  assign("notes", "notes", patch.notes?.trim() || null);
  assign("confidential", "confidential", patch.confidential);
  assign("archived", "archivedAt", patch.archived ? now : null);
  if (item.kind === "library" && patch.entity === null) invalid("Choose Company, Lab or both.");

  if (item.kind === "issued") {
    if (Object.keys(set).length) out.push(db.update(schema.documents).set(set).where(eq(schema.documents.id, item.id)));
  } else if (item.kind === "upload") {
    if (Object.keys(set).length) out.push(db.update(schema.personFiles).set({ ...set, updatedAt: now }).where(eq(schema.personFiles.id, item.id)));
  } else {
    out.push(db.update(schema.libraryItems).set({ ...set, updatedBy: viewer.id, updatedAt: now }).where(eq(schema.libraryItems.id, item.id)));
  }
  if (patch.tags !== undefined) out.push(...tagStatements(db, item.kind, item.id, normalizeTags(patch.tags)));

  if (someoneElses && item.person) {
    const notice = (field: "title" | "category", from: string, to: string) =>
      db.insert(schema.fileChanges).values({ id: newId("fch", now), personFileId: item.id, ownerId: item.person!.id, field, oldValue: from, newValue: to, actorId: viewer.id, at: now });
    if (renamed) out.push(notice("title", item.title, patch.title!.trim()));
    if (moved) out.push(notice("category", categoryPath(categories, item.categoryId), categoryPath(categories, patch.categoryId!)));
  }
  return out;
}

/** "Moved to Funding; tags grant, 2026" for the history and the audit log. */
export function describeChange(item: HubItem, patch: HubItemPatch, categories: DocumentCategory[]): string {
  const out: string[] = [];
  if (patch.title !== undefined && patch.title.trim() !== item.title) out.push(`Renamed it to "${patch.title.trim()}"`);
  if (patch.categoryId !== undefined && patch.categoryId !== item.categoryId) out.push(`Moved it to ${categoryPath(categories, patch.categoryId)}`);
  if (patch.archived !== undefined && patch.archived !== item.archived) out.push(patch.archived ? "Archived it" : "Restored it");
  if (patch.confidential !== undefined && patch.confidential !== item.confidential) out.push(patch.confidential ? "Marked it confidential" : "Made it visible to Admins");
  if (patch.tags !== undefined) {
    const next = normalizeTags(patch.tags);
    if (next.join(",") !== item.tags.join(",")) out.push(next.length ? `Set the tags to ${next.join(", ")}` : "Removed the tags");
  }
  if (patch.expiresOn !== undefined && patch.expiresOn !== item.expiresOn) out.push(patch.expiresOn ? `Set it to expire on ${patch.expiresOn}` : "Removed the expiry date");
  if (patch.signedOn !== undefined && patch.signedOn !== item.signedOn) out.push(patch.signedOn ? `Set the signed date to ${patch.signedOn}` : "Removed the signed date");
  if (patch.entity !== undefined && patch.entity !== item.entity) out.push("Changed the entity");
  if (patch.personId !== undefined && patch.personId !== (item.person?.id ?? null)) out.push(patch.personId ? "Linked a person" : "Removed the person");
  if (patch.projectId !== undefined && patch.projectId !== (item.project?.id ?? null)) out.push(patch.projectId ? "Linked a project" : "Removed the project");
  if (patch.opportunityId !== undefined && patch.opportunityId !== (item.opportunity?.id ?? null)) out.push(patch.opportunityId ? "Linked a funding call" : "Removed the funding call");
  if (patch.counterparty !== undefined && (patch.counterparty?.trim() || null) !== item.counterparty) out.push("Changed the counterparty");
  if (patch.notes !== undefined && (patch.notes?.trim() || null) !== item.notes) out.push("Changed the notes");
  return out.length ? out.join("; ") : "Saved without changes";
}

export async function updateHubItem(c: Context<AppEnv>, origin: string, viewer: Viewer, kind: HubItemKind, id: string, patch: HubItemPatch): Promise<HubItem> {
  const db = c.var.db;
  const [item, categories] = await Promise.all([loadHubItem(db, origin, viewer, kind, id), loadCategories(db)]);
  await assertLinks(db, patch);
  const statements = changeStatements(db, viewer, item, patch, categories);
  if (statements.length) {
    await db.batch([
      ...statements,
      auditInsert(db, c, { actorId: viewer.id, action: "document.organised", target: { type: "document", id, label: item.title }, details: describeChange(item, patch, categories) }),
    ] as unknown as [Batch, ...Batch[]]);
  }
  return loadHubItem(db, origin, viewer, kind, id);
}

/** Moves, tags or archives many items in one batch. Items the viewer may not change that way are skipped. */
export async function bulkUpdate(c: Context<AppEnv>, origin: string, viewer: Viewer, input: HubBulkInput): Promise<HubBulkResult> {
  const db = c.var.db;
  const [items, categories] = await Promise.all([loadHubItems(db, origin, viewer), loadCategories(db)]);
  const byKey = new Map(items.map((i) => [`${i.kind}:${i.id}`, i]));
  const addTags = normalizeTags(input.addTags);
  const removeTags = new Set(normalizeTags(input.removeTags));
  const statements: Batch[] = [];
  const now = Date.now();
  let updated = 0;
  let skipped = 0;
  for (const ref of input.items) {
    const item = byKey.get(`${ref.kind}:${ref.id}`);
    if (!item) {
      skipped += 1;
      continue;
    }
    const patch: HubItemPatch = {};
    if (input.categoryId && input.categoryId !== item.categoryId) patch.categoryId = input.categoryId;
    if (input.archived !== undefined && item.kind !== "issued" && input.archived !== item.archived) patch.archived = input.archived;
    if (addTags.length || removeTags.size) patch.tags = [...item.tags.filter((t) => !removeTags.has(t)), ...addTags];
    if (input.archived !== undefined && item.kind === "issued") {
      skipped += 1;
      continue;
    }
    try {
      const next = changeStatements(db, viewer, item, patch, categories, now);
      statements.push(...next, auditInsert(db, c, { actorId: viewer.id, action: "document.organised", target: { type: "document", id: item.id, label: item.title }, details: describeChange(item, patch, categories) }));
      updated += 1;
    } catch {
      skipped += 1;
    }
  }
  if (statements.length) {
    for (let i = 0; i < statements.length; i += 50) await db.batch(statements.slice(i, i + 50) as [Batch, ...Batch[]]);
  }
  return { updated, skipped };
}

export async function createLibraryItem(c: Context<AppEnv>, origin: string, viewer: Viewer, input: LibraryItemInput): Promise<LibraryItem> {
  const db = c.var.db;
  const categories = await loadCategories(db);
  liveCategory(categories, input.categoryId);
  if (input.confidential && !isSuperadmin(viewer)) forbidden("Only a Superadmin can mark a file confidential.");
  await assertLinks(db, input);
  const now = Date.now();
  const id = newId("lib", now);
  const tags = normalizeTags(input.tags);
  await db.batch([
    db.insert(schema.libraryItems).values({
      id,
      title: input.title.trim(),
      categoryId: input.categoryId,
      entity: input.entity,
      counterparty: input.counterparty?.trim() || null,
      personId: input.personId ?? null,
      projectId: input.projectId ?? null,
      opportunityId: input.opportunityId ?? null,
      signedOn: input.signedOn ?? null,
      expiresOn: input.expiresOn ?? null,
      notes: input.notes?.trim() || null,
      confidential: input.confidential ?? false,
      createdBy: viewer.id,
      createdAt: now,
      updatedAt: now,
    }),
    ...(tags.length ? [db.insert(schema.documentTagLinks).values(tags.map((tag) => ({ itemKind: "library", itemId: id, tag })))] : []),
    auditInsert(db, c, { actorId: viewer.id, action: "document.organised", target: { type: "document", id, label: input.title }, details: "Added it" }),
  ] as [Batch, ...Batch[]]);
  return { ...(await loadHubItem(db, origin, viewer, "library", id)), kind: "library", files: [] };
}

/** The next version number for an organisation file's new file. */
export async function nextLibraryVersion(db: Db, itemId: string): Promise<number> {
  const row = await db.select({ max: sql<number>`coalesce(max(${schema.libraryFiles.version}), 0)` }).from(schema.libraryFiles).where(eq(schema.libraryFiles.itemId, itemId)).get();
  return (row?.max ?? 0) + 1;
}

// ---------- Change notices for the owner ----------

/** Undismissed changes from the last 30 days to the owner's own files, by file. */
export async function changesFor(db: Db, origin: string, ownerId: string): Promise<Map<string, FileChange[]>> {
  const since = Date.now() - CHANGE_NOTICE_DAYS * 86_400_000;
  const rows = await db
    .select()
    .from(schema.fileChanges)
    .where(and(eq(schema.fileChanges.ownerId, ownerId), isNull(schema.fileChanges.dismissedAt), gte(schema.fileChanges.at, since)))
    .orderBy(asc(schema.fileChanges.at))
    .all();
  const out = new Map<string, FileChange[]>();
  if (rows.length === 0) return out;
  const refs = await loadPersonRefs(db, origin, [...new Set(rows.map((r) => r.actorId))]);
  for (const r of rows) {
    out.set(r.personFileId, [
      ...(out.get(r.personFileId) ?? []),
      { id: r.id, field: r.field, from: r.oldValue, to: r.newValue, by: refOrPlaceholder(refs, r.actorId), at: iso(r.at) },
    ]);
  }
  return out;
}

export async function dismissChanges(db: Db, ownerId: string, personFileId: string): Promise<void> {
  await db
    .update(schema.fileChanges)
    .set({ dismissedAt: Date.now() })
    .where(and(eq(schema.fileChanges.ownerId, ownerId), eq(schema.fileChanges.personFileId, personFileId), isNull(schema.fileChanges.dismissedAt)));
}

// ---------- History ----------

const DOC_ACTION: Record<string, (v: Record<string, unknown> | null) => string> = {
  created: () => "Created the draft",
  draft_saved: () => "Saved the draft",
  discarded: () => "Discarded the draft",
  restored: () => "Brought the draft back",
  issued: (v) => `Issued it${typeof v?.referenceNo === "string" ? ` as ${v.referenceNo}` : ""}`,
  revoked: (v) => `Revoked it${typeof v?.reason === "string" ? `: ${v.reason}` : ""}`,
  revised: () => "Started a revision",
};

/** What happened to an item, newest first: filing changes, views and, for letters, drafting, issue and revoke. At most 60. */
export async function hubHistory(db: Db, origin: string, viewer: Viewer, kind: HubItemKind, id: string): Promise<HubHistoryEntry[]> {
  await loadHubItem(db, origin, viewer, kind, id);
  const [audit, docHistory] = await Promise.all([
    db
      .select()
      .from(schema.auditLog)
      .where(and(eq(schema.auditLog.targetId, id), inArray(schema.auditLog.action, ["document.organised", "document.viewed", "document.issued", "document.revoked"])))
      .orderBy(desc(schema.auditLog.createdAt))
      .limit(60)
      .all(),
    kind === "issued" ? db.select().from(schema.documentHistory).where(eq(schema.documentHistory.documentId, id)).orderBy(desc(schema.documentHistory.at)).limit(40).all() : [],
  ]);
  // When it was added, and each new version of an organisation file.
  const added: { id: string; at: number; actorId: string; text: string }[] = [];
  if (kind === "library") {
    const [row, versions] = await Promise.all([
      db.select({ by: schema.libraryItems.createdBy, at: schema.libraryItems.createdAt }).from(schema.libraryItems).where(eq(schema.libraryItems.id, id)).get(),
      db.select().from(schema.libraryFiles).where(eq(schema.libraryFiles.itemId, id)).all(),
    ]);
    if (row) added.push({ id: `${id}-added`, at: row.at, actorId: row.by, text: "Added it" });
    for (const v of versions) if (v.version > 1) added.push({ id: v.id, at: v.uploadedAt, actorId: v.uploadedBy, text: `Uploaded version ${v.version}` });
  } else if (kind === "upload") {
    const row = await db.select({ by: schema.personFiles.uploadedBy, at: schema.personFiles.uploadedAt }).from(schema.personFiles).where(eq(schema.personFiles.id, id)).get();
    if (row) added.push({ id: `${id}-added`, at: row.at, actorId: row.by, text: "Added it" });
  }
  const refs = await loadPersonRefs(db, origin, [...new Set([...audit.map((a) => a.actorId), ...docHistory.map((h) => h.actorId), ...added.map((a) => a.actorId)])]);
  const entries: HubHistoryEntry[] = [
    // Issue and revoke are in the document's own history; the audit copy would repeat them.
    ...audit
      .filter((a) => a.action === "document.organised" || a.action === "document.viewed")
      .map((a) => ({ id: a.id, at: iso(a.createdAt), actor: refOrPlaceholder(refs, a.actorId), text: a.action === "document.viewed" ? "Opened it" : a.details })),
    ...docHistory.map((h) => ({ id: h.id, at: iso(h.at), actor: refOrPlaceholder(refs, h.actorId), text: (DOC_ACTION[h.action] ?? (() => h.action))(h.newValue ?? null) })),
    ...added.map((a) => ({ id: a.id, at: iso(a.at), actor: refOrPlaceholder(refs, a.actorId), text: a.text })),
  ];
  return entries.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60);
}

// ---------- Members: organisation files of their projects ----------

/** Project ids the person belongs to now. */
export async function projectIdsOf(db: Db, userId: string): Promise<string[]> {
  const rows = await db
    .select({ id: schema.projectMembers.projectId })
    .from(schema.projectMembers)
    .where(and(eq(schema.projectMembers.userId, userId), isNull(schema.projectMembers.removedAt)))
    .all();
  return rows.map((r) => r.id);
}

/**
 * Organisation files linked to one project, for its Files tab, never archived ones. Confidential ones only for
 * Superadmins, as in the Hub (loadHubItems leaves them out for everyone else). The caller checks that the viewer may
 * see the project; anyone who may can open these (see the library_file access check).
 */
export async function projectDocuments(db: Db, origin: string, viewer: Viewer, projectId: string): Promise<HubItem[]> {
  const items = await loadHubItems(db, origin, viewer, { kinds: ["library"] });
  return items.filter((i) => i.kind === "library" && !i.archived && i.project?.id === projectId && (!i.confidential || isSuperadmin(viewer)));
}

/** Organisation files linked to the person's projects: never confidential or archived. */
export async function projectFilesFor(db: Db, origin: string, viewer: Viewer): Promise<HubItem[]> {
  const projects = new Set(await projectIdsOf(db, viewer.id));
  if (projects.size === 0) return [];
  const asMember: Viewer = { ...viewer, level: "member" };
  const items = await loadHubItems(db, origin, asMember, { kinds: ["library"] });
  return items
    .filter((i) => i.kind === "library" && !i.confidential && !i.archived && i.project && projects.has(i.project.id))
    .sort((a, b) => b.date.localeCompare(a.date));
}