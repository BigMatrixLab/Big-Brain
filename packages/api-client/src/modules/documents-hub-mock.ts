import type {
  CategoryInput,
  CreateExplorerFolderInput,
  ExplorerFile,
  ExplorerFolder,
  ExplorerFolderPatch,
  ExplorerPlaceInput,
  ExplorerShare,
  ExplorerShareOwner,
  ExplorerShares,
  ExplorerView,
  CategoryPatch,
  DocumentCategory,
  DocumentRecord,
  FileChange,
  FileInput,
  HubBulkInput,
  HubBulkResult,
  HubCounts,
  HubEntity,
  HubFile,
  HubHistoryEntry,
  HubItem,
  HubItemKind,
  HubItemPatch,
  HubItemRef,
  HubItemsPage,
  HubItemsQuery,
  LibraryDeleteResult,
  LibraryDeletionRequest,
  LibraryItem,
  LibraryItemInput,
  Level,
  Person,
  PersonFileInput,
  StorageUsage,
  StoredFile,
  UploadedDocument,
} from "@big-brain/types";
import { dhakaDayKey } from "@big-brain/shared";
import { blobUrl, rememberBlob } from "../mock/blobs";
import { people as fixturePeople, personRef, projectSeeds } from "../mock/fixtures";
import { conflict, hasLevel, invalid, mockList, mockRead, mockWrite, newId, notFound, nowIso, requireLevel, viewer } from "../mock/transport";
import { ApiError } from "../errors";
import type { FileUrlOptions } from "../files";
import {
  CHANGE_NOTICE_DAYS,
  DEFAULT_CATEGORIES,
  DEFAULT_UPLOAD_CATEGORY,
  LIBRARY_SEEDS,
  LINK_NAMES,
  STORAGE_LIMIT_BYTES,
  STORAGE_WARN_BYTES,
  categoryPath,
  entityName,
  exportPath,
  moduleLabel,
  countHubItems,
  defaultIssuedCategory,
  normalizeTags,
  pageHubItems,
  visibleTo,
} from "./documents-hub";

/*
 * The organised Hub in mock mode: categories, tags, organisation files and change notices, over the
 * documents mock's letters and uploads. Same rules as apps/api/src/modules/documents/hub.ts.
 */

export interface HubHooks {
  documents(): DocumentRecord[];
  uploads(): UploadedDocument[];
  addUpload(upload: UploadedDocument): void;
  /** Who a document not tied to a person is for (payee, client, vendor, audience), shown as its counterparty. */
  party?(doc: DocumentRecord): string | null;
}

interface Meta {
  categoryId?: string;
  entity?: HubEntity | null;
  projectId?: string | null;
  opportunityId?: string | null;
  notes?: string | null;
  expiresOn?: string | null;
  archived?: boolean;
  updatedAt?: string;
}

interface LibraryRow {
  id: string;
  title: string;
  categoryId: string;
  entity: HubEntity;
  counterparty: string | null;
  personId: string | null;
  projectId: string | null;
  opportunityId: string | null;
  signedOn: string | null;
  expiresOn: string | null;
  notes: string | null;
  confidential: boolean;
  archived: boolean;
  /** Deleted: hidden from every list. */
  deleted?: boolean;
  createdAt: string;
  updatedAt: string;
  files: HubFile[];
}

/** A request to delete a confidential file, waiting for a different Superadmin. */
interface DeletionRow {
  id: string;
  itemId: string;
  itemTitle: string;
  requestedBy: string;
  requestedAt: string;
  status: "pending" | "approved" | "declined" | "withdrawn";
}

interface HubState {
  categories: DocumentCategory[];
  meta: Map<string, Meta>;
  library: LibraryRow[];
  deletions: DeletionRow[];
  tags: Map<string, string[]>;
  changes: Array<FileChange & { uploadId: string; ownerId: string; dismissed?: boolean }>;
  /** Standing in for the audit log: what happened to each item. */
  history: Map<string, HubHistoryEntry[]>;
  /** The explorer: folders and placements are per owner. */
  folders: Array<{ id: string; ownerId: string; parentId: string | null; name: string }>;
  placements: Map<string, string>;
  shares: Array<{ ownerId: string; viewerId: string; at: string }>;
}

function fresh(): HubState {
  const tags = new Map<string, string[]>();
  for (const l of LIBRARY_SEEDS) tags.set(`library:${l.id}`, normalizeTags(l.tags));
  return {
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
    meta: new Map(),
    deletions: [],
    tags,
    changes: [],
    history: new Map(),
    folders: [],
    placements: new Map(),
    shares: [],
    library: LIBRARY_SEEDS.map((l) => ({
      id: l.id,
      title: l.title,
      categoryId: l.categoryId,
      entity: l.entity,
      counterparty: l.counterparty ?? null,
      personId: l.personId ?? null,
      projectId: l.projectId ?? null,
      opportunityId: l.opportunityId ?? null,
      signedOn: l.signedOn ?? null,
      expiresOn: l.expiresOn ?? null,
      notes: l.notes ?? null,
      confidential: l.confidential ?? false,
      archived: false,
      createdAt: l.createdAt,
      updatedAt: l.createdAt,
      files: [{ id: `fil_${l.id}`, ...l.file, version: 1, uploadedAt: l.createdAt, uploadedBy: personRef(l.createdBy) }],
    })),
  };
}

let state: HubState = fresh();

export function resetMockHub(): void {
  state = fresh();
}

const key = (kind: HubItemKind, id: string) => `${kind}:${id}`;
const link = (id: string | null | undefined) => (id ? { id, name: LINK_NAMES[id] ?? id } : null);
const today = () => dhakaDayKey(nowIso());

function requireAdmin(): void {
  requireLevel("admin", "Only Admins and Superadmins can use the Document Hub.");
}

function allItems(hooks: HubHooks): HubItem[] {
  const out: HubItem[] = [];
  for (const doc of hooks.documents()) {
    const m = state.meta.get(key("issued", doc.id)) ?? {};
    out.push({
      kind: "issued",
      id: doc.id,
      title: doc.title,
      categoryId: m.categoryId ?? defaultIssuedCategory(doc.typeId),
      entity: doc.entityId,
      person: doc.person,
      project: link(m.projectId),
      opportunity: link(m.opportunityId),
      counterparty: hooks.party?.(doc) ?? null,
      signedOn: doc.issuedAt ? dhakaDayKey(doc.issuedAt) : null,
      expiresOn: m.expiresOn ?? null,
      tags: state.tags.get(key("issued", doc.id)) ?? [],
      notes: m.notes ?? null,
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
  for (const u of hooks.uploads()) {
    const m = state.meta.get(key("upload", u.id)) ?? {};
    out.push({
      kind: "upload",
      id: u.id,
      title: u.title,
      categoryId: m.categoryId ?? DEFAULT_UPLOAD_CATEGORY,
      entity: m.entity ?? null,
      person: u.owner,
      project: link(m.projectId),
      opportunity: null,
      counterparty: null,
      signedOn: null,
      expiresOn: m.expiresOn ?? null,
      tags: state.tags.get(key("upload", u.id)) ?? [],
      notes: m.notes ?? null,
      confidential: false,
      archived: m.archived ?? false,
      status: null,
      referenceNumber: null,
      typeId: null,
      file: { id: u.fileId ?? u.id, fileName: u.fileName, size: u.size, mimeType: u.mimeType, version: 1, uploadedAt: u.uploadedAt, uploadedBy: u.owner },
      date: u.uploadedAt,
      updatedAt: m.updatedAt ?? u.uploadedAt,
    });
  }
  for (const l of state.library) {
    if (l.deleted) continue;
    const waiting = state.deletions.find((d) => d.itemId === l.id && d.status === "pending");
    out.push({
      kind: "library",
      id: l.id,
      title: l.title,
      categoryId: l.categoryId,
      entity: l.entity,
      person: l.personId ? personRef(l.personId) : null,
      project: link(l.projectId),
      opportunity: link(l.opportunityId),
      counterparty: l.counterparty,
      signedOn: l.signedOn,
      expiresOn: l.expiresOn,
      tags: state.tags.get(key("library", l.id)) ?? [],
      notes: l.notes,
      confidential: l.confidential,
      archived: l.archived,
      status: null,
      referenceNumber: null,
      typeId: null,
      file: l.files[0] ?? null,
      date: l.createdAt,
      updatedAt: l.updatedAt,
      ...(l.confidential ? { deletion: waiting ? toRequest(waiting) : null } : {}),
    });
  }
  return visibleTo(out, hasLevel("superadmin"));
}

function toRequest(d: DeletionRow): LibraryDeletionRequest {
  return { id: d.id, itemId: d.itemId, itemTitle: d.itemTitle, requestedBy: personRef(d.requestedBy), requestedAt: d.requestedAt };
}

function requireSuperadmin(): void {
  requireLevel("superadmin", "Only Superadmins can delete organisation files.");
}

function pendingRequest(id: string): DeletionRow {
  const row = state.deletions.find((d) => d.id === id) ?? notFound("That deletion request");
  if (row.status !== "pending") conflict(row.status === "approved" ? "That file was already deleted." : `That request was already ${row.status}.`);
  return row;
}

function findItem(hooks: HubHooks, kind: HubItemKind, id: string): HubItem {
  return allItems(hooks).find((i) => i.kind === kind && i.id === id) ?? notFound("That document");
}

function liveCategory(id: string, current?: string): DocumentCategory {
  const cat = state.categories.find((c) => c.id === id) ?? notFound("That category");
  if (cat.retired && cat.id !== current) invalid("That category is retired. Choose another one.");
  return cat;
}

const ISSUED_FIELDS = new Set<keyof HubItemPatch>(["categoryId", "projectId", "opportunityId", "notes", "expiresOn", "tags"]);
const UPLOAD_FIELDS = new Set<keyof HubItemPatch>(["title", "categoryId", "entity", "projectId", "notes", "expiresOn", "tags", "archived"]);

/** Applies one change with the same rules as the API. Throws when a rule is broken. */
function apply(hooks: HubHooks, item: HubItem, patch: HubItemPatch): void {
  const me = viewer();
  const superadmin = hasLevel("superadmin", me);
  const keys = (Object.keys(patch) as (keyof HubItemPatch)[]).filter((k) => patch[k] !== undefined);
  const allowed = item.kind === "issued" ? ISSUED_FIELDS : item.kind === "upload" ? UPLOAD_FIELDS : null;
  if (allowed && keys.some((k) => !allowed.has(k))) {
    invalid(item.kind === "issued" ? "Issued letters are locked. Only the filing details can change." : "That cannot change on a person's file.");
  }
  if (patch.categoryId !== undefined) liveCategory(patch.categoryId, item.categoryId);
  if (patch.confidential !== undefined && patch.confidential !== item.confidential && !superadmin) {
    throw new ApiError("forbidden", "Only a Superadmin can mark a file confidential.", 403);
  }
  const someoneElses = item.kind === "upload" && item.person?.id !== me.id;
  const renamed = patch.title !== undefined && patch.title.trim() !== item.title;
  const moved = patch.categoryId !== undefined && patch.categoryId !== item.categoryId;
  if (someoneElses && (renamed || moved) && !superadmin) throw new ApiError("forbidden", "Only a Superadmin can rename or move someone's own file.", 403);
  if (item.kind === "upload" && patch.entity === "both") invalid("A person's file belongs to Company or Lab, not both.");

  const now = nowIso();
  const k0 = key(item.kind, item.id);
  state.history.set(k0, [{ id: newId("hst"), at: now, actor: personRef(me.id), text: describe(item, patch) }, ...(state.history.get(k0) ?? [])]);
  if (patch.tags !== undefined) state.tags.set(key(item.kind, item.id), normalizeTags(patch.tags));
  if (someoneElses && item.person) {
    const by = personRef(me.id);
    const base = { uploadId: item.id, ownerId: item.person.id, by, at: now };
    if (renamed) state.changes.push({ ...base, id: newId("fch"), field: "title", from: item.title, to: patch.title!.trim() });
    if (moved) state.changes.push({ ...base, id: newId("fch"), field: "category", from: categoryPath(state.categories, item.categoryId), to: categoryPath(state.categories, patch.categoryId!) });
  }
  if (item.kind === "library") {
    const row = state.library.find((l) => l.id === item.id) ?? notFound("That document");
    if (patch.entity === null) invalid("Choose Company, Lab or both.");
    Object.assign(row, {
      ...(patch.title !== undefined ? { title: patch.title.trim() } : {}),
      ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
      ...(patch.entity !== undefined ? { entity: patch.entity } : {}),
      ...(patch.personId !== undefined ? { personId: patch.personId } : {}),
      ...(patch.projectId !== undefined ? { projectId: patch.projectId } : {}),
      ...(patch.opportunityId !== undefined ? { opportunityId: patch.opportunityId } : {}),
      ...(patch.counterparty !== undefined ? { counterparty: patch.counterparty?.trim() || null } : {}),
      ...(patch.signedOn !== undefined ? { signedOn: patch.signedOn } : {}),
      ...(patch.expiresOn !== undefined ? { expiresOn: patch.expiresOn } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes?.trim() || null } : {}),
      ...(patch.confidential !== undefined ? { confidential: patch.confidential } : {}),
      ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
      updatedAt: now,
    });
    return;
  }
  if (item.kind === "upload" && patch.title !== undefined) {
    const upload = hooks.uploads().find((u) => u.id === item.id);
    if (upload) upload.title = patch.title.trim();
  }
  const k = key(item.kind, item.id);
  const m = { ...(state.meta.get(k) ?? {}) };
  if (patch.categoryId !== undefined) m.categoryId = patch.categoryId;
  if (patch.entity !== undefined) m.entity = patch.entity;
  if (patch.projectId !== undefined) m.projectId = patch.projectId;
  if (patch.opportunityId !== undefined) m.opportunityId = patch.opportunityId;
  if (patch.notes !== undefined) m.notes = patch.notes?.trim() || null;
  if (patch.expiresOn !== undefined) m.expiresOn = patch.expiresOn;
  if (patch.archived !== undefined) m.archived = patch.archived;
  m.updatedAt = now;
  state.meta.set(k, m);
}

/** Same wording as the API's history. */
function describe(item: HubItem, patch: HubItemPatch): string {
  const out: string[] = [];
  if (patch.title !== undefined && patch.title.trim() !== item.title) out.push(`Renamed it to "${patch.title.trim()}"`);
  if (patch.categoryId !== undefined && patch.categoryId !== item.categoryId) out.push(`Moved it to ${categoryPath(state.categories, patch.categoryId)}`);
  if (patch.archived !== undefined && patch.archived !== item.archived) out.push(patch.archived ? "Archived it" : "Restored it");
  if (patch.confidential !== undefined && patch.confidential !== item.confidential) out.push(patch.confidential ? "Marked it confidential" : "Made it visible to Admins");
  if (patch.tags !== undefined) {
    const next = normalizeTags(patch.tags);
    if (next.join(",") !== item.tags.join(",")) out.push(next.length ? `Set the tags to ${next.join(", ")}` : "Removed the tags");
  }
  if (patch.expiresOn !== undefined && patch.expiresOn !== item.expiresOn) out.push(patch.expiresOn ? `Set it to expire on ${patch.expiresOn}` : "Removed the expiry date");
  if (patch.notes !== undefined && (patch.notes?.trim() || null) !== item.notes) out.push("Changed the notes");
  if (patch.projectId !== undefined && patch.projectId !== (item.project?.id ?? null)) out.push(patch.projectId ? "Linked a project" : "Removed the project");
  return out.length ? out.join("; ") : "Saved without changes";
}

/** Organisation files linked to one project, for its Files tab. Never archived; confidential ones for Superadmins only. */
export function mockProjectDocuments(projectId: string): HubItem[] {
  return projectLibrary((id) => id === projectId, viewer().level === "superadmin");
}

/** Organisation files linked to the person's projects. Never confidential or archived. */
export function mockProjectFilesFor(userId: string): HubItem[] {
  const mine = new Set<string>(projectSeeds.filter((p) => (p.memberIds as readonly string[]).includes(userId)).map((p) => p.id));
  return projectLibrary((id) => mine.has(id));
}

function projectLibrary(wanted: (projectId: string) => boolean, confidential = false): HubItem[] {
  return state.library
    .filter((l) => (confidential || !l.confidential) && !l.archived && l.projectId !== null && wanted(l.projectId))
    .map((l) => ({
      kind: "library" as const,
      id: l.id,
      title: l.title,
      categoryId: l.categoryId,
      entity: l.entity,
      person: l.personId ? personRef(l.personId) : null,
      project: link(l.projectId),
      opportunity: link(l.opportunityId),
      counterparty: l.counterparty,
      signedOn: l.signedOn,
      expiresOn: l.expiresOn,
      tags: state.tags.get(key("library", l.id)) ?? [],
      notes: l.notes,
      confidential: l.confidential,
      archived: false,
      status: null,
      referenceNumber: null,
      typeId: null,
      file: l.files[0] ?? null,
      date: l.createdAt,
      updatedAt: l.updatedAt,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Sizes the mock reports for modules it does not model file by file. */
const OTHER_MODULES: Array<{ module: string; bytes: number; files: number }> = [
  { module: "chat", bytes: 412_000_000, files: 860 },
  { module: "card", bytes: 238_000_000, files: 214 },
  { module: "expense", bytes: 96_000_000, files: 188 },
  { module: "fund", bytes: 54_000_000, files: 41 },
  { module: "avatar", bytes: 6_400_000, files: 14 },
];

function storedFilesNow(hooks: HubHooks): StoredFile[] {
  const out: StoredFile[] = [];
  for (const l of state.library) {
    for (const f of l.files) {
      const [top, sub] = categoryPath(state.categories, l.categoryId).split(" › ");
      out.push({
        id: f.id,
        name: f.fileName,
        module: "library_file",
        moduleLabel: moduleLabel("library_file"),
        entity: entityName(l.entity),
        project: l.projectId ? (LINK_NAMES[l.projectId] ?? null) : null,
        owner: f.uploadedBy.name,
        uploadedAt: f.uploadedAt,
        size: f.size,
        sha256: null,
        storageKey: `library_file/${f.id}`,
        path: exportPath({ entity: entityName(l.entity), folder: top ?? "Other", subfolder: sub, title: l.title, fileName: f.fileName, version: f.version }),
      });
    }
  }
  for (const u of hooks.uploads()) {
    out.push({
      id: u.fileId ?? u.id,
      name: u.fileName,
      module: "person_file",
      moduleLabel: moduleLabel("person_file"),
      entity: null,
      project: null,
      owner: u.owner.name,
      uploadedAt: u.uploadedAt,
      size: u.size,
      sha256: null,
      storageKey: `person_file/${u.id}`,
      path: exportPath({ entity: "People", folder: u.owner.name, title: u.title, fileName: u.fileName }),
    });
  }
  return out;
}

function libraryItem(hooks: HubHooks, id: string): LibraryItem {
  const item = findItem(hooks, "library", id);
  const row = state.library.find((l) => l.id === id) ?? notFound("That document");
  return { ...item, kind: "library", files: [...row.files] };
}

/** Undismissed changes from the last 30 days to the viewer's own files. For My documents. */
export function mockChangesFor(ownerId: string, uploadId: string): FileChange[] | undefined {
  const since = Date.parse(nowIso()) - CHANGE_NOTICE_DAYS * 86_400_000;
  const list = state.changes
    .filter((c) => c.ownerId === ownerId && c.uploadId === uploadId && !c.dismissed && Date.parse(c.at) >= since)
    .map(({ uploadId: _u, ownerId: _o, dismissed: _d, ...change }) => change);
  return list.length ? list : undefined;
}

/** Archived uploads stay out of My documents. */
export function mockUploadArchived(uploadId: string): boolean {
  return state.meta.get(key("upload", uploadId))?.archived ?? false;
}

// ---------- Explorer (same rules as apps/api/src/modules/documents/explorer.ts) ----------

const EXPLORER_DEPTH = 8;
const sortName = <T extends { name: string }>(list: T[]) => [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

/** What this person files: Admins and Superadmins the Hub's documents, Members only their own letters and files. */
function explorerScope(hooks: HubHooks, who: { id: string; level: Level }): Map<string, HubItem> {
  const out = new Map<string, HubItem>();
  for (const item of allItems(hooks)) {
    if (item.archived || (item.kind === "issued" && item.status === "draft")) continue;
    if (item.confidential && who.level !== "superadmin") continue;
    if (!hasLevel("admin", who as Person) && (item.kind === "library" || item.person?.id !== who.id)) continue;
    out.set(key(item.kind, item.id), item);
  }
  return out;
}

function ownFolder(ownerId: string, id: string) {
  return state.folders.find((f) => f.id === id && f.ownerId === ownerId) ?? notFound("That folder");
}

function below(ownerId: string, id: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length; i += 1) for (const f of state.folders) if (f.ownerId === ownerId && f.parentId === out[i]) out.push(f.id);
  return out;
}

function depthOf(id: string | null): number {
  let depth = 0;
  for (let at = id; at; at = state.folders.find((f) => f.id === at)?.parentId ?? null) depth += 1;
  return depth;
}

function assertNameFree(ownerId: string, parentId: string | null, name: string, exceptId?: string) {
  if (state.folders.some((f) => f.ownerId === ownerId && f.id !== exceptId && f.parentId === parentId && f.name.toLowerCase() === name.toLowerCase())) {
    conflict(`There is already a folder called "${name}" here.`);
  }
}

function folderOut(ownerId: string, f: { id: string; parentId: string | null; name: string }, scope?: Map<string, HubItem>): ExplorerFolder {
  const itemCount = [...state.placements.entries()].filter(([k, folderId]) => folderId === f.id && k.startsWith(`${ownerId}|`) && (!scope || scope.has(k.slice(ownerId.length + 1)))).length;
  return { id: f.id, parentId: f.parentId, name: f.name, itemCount, folderCount: state.folders.filter((x) => x.ownerId === ownerId && x.parentId === f.id).length };
}

function mockExplorerMethods(hooks: HubHooks) {
  return {
    explorer: (query: { owner?: string; folder?: string | null } = {}) =>
      mockRead((): ExplorerView => {
        const me = viewer();
        const ownerId = query.owner ?? me.id;
        const owner = fixturePeople.find((p) => p.id === ownerId);
        if (!owner) notFound("That explorer");
        if (ownerId !== me.id) {
          const shared = state.shares.some((s) => s.ownerId === ownerId && s.viewerId === me.id);
          if (owner.status !== "active" || !shared || !hasLevel(owner.level, me)) notFound("That explorer");
        }
        const own = ownerId === me.id;
        const ownerScope = explorerScope(hooks, owner);
        const viewerScope = own ? ownerScope : explorerScope(hooks, me);
        const folders = state.folders.filter((f) => f.ownerId === ownerId);
        if (query.folder && !folders.some((f) => f.id === query.folder)) notFound("That folder");
        const here = query.folder ?? null;
        const placed = (k: string) => {
          const folderId = state.placements.get(`${ownerId}|${k}`);
          return folderId && folders.some((f) => f.id === folderId) ? folderId : null;
        };
        const wanted = [...ownerScope.entries()].filter(([k]) => placed(k) === here).map(([, item]) => item).sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
        const files: ExplorerFile[] = wanted.slice(0, 300).map((item) => {
          const open = viewerScope.has(key(item.kind, item.id));
          return { kind: item.kind, id: item.id, locked: !open, item: open ? item : null };
        });
        return { owner: personRef(ownerId), readOnly: !own, folders: sortName(folders.map((f) => folderOut(ownerId, f, ownerScope))), folderId: here, files, total: wanted.length };
      }),

    explorerSharedWithMe: () =>
      mockRead((): ExplorerShareOwner[] => {
        const me = viewer();
        return state.shares
          .filter((s) => s.viewerId === me.id)
          .filter((s) => {
            const owner = fixturePeople.find((p) => p.id === s.ownerId);
            return !!owner && owner.status === "active" && hasLevel(owner.level, me);
          })
          .map((s) => ({ person: personRef(s.ownerId), sharedAt: s.at }))
          .sort((a, b) => a.person.name.localeCompare(b.person.name));
      }),

    explorerShares: () => mockRead((): ExplorerShares => sharesOf(viewer())),

    setExplorerShares: (userIds: string[]) =>
      mockWrite((): ExplorerShares => {
        const me = viewer();
        const wanted = [...new Set(userIds)].filter((id) => id !== me.id);
        for (const id of wanted) {
          const person = fixturePeople.find((p) => p.id === id && p.status === "active") ?? notFound("That person");
          if (!hasLevel(me.level, person)) invalid(`${person.name} cannot see your explorer. It can be shared only with people at your level or above.`);
        }
        const now = nowIso();
        state.shares = [
          ...state.shares.filter((s) => s.ownerId !== me.id),
          ...wanted.map((id) => ({ ownerId: me.id, viewerId: id, at: state.shares.find((s) => s.ownerId === me.id && s.viewerId === id)?.at ?? now })),
        ];
        return sharesOf(me);
      }),

    createExplorerFolder: (input: CreateExplorerFolderInput) =>
      mockWrite((): ExplorerFolder => {
        const me = viewer();
        const name = input.name.trim();
        if (!name) invalid("Name the folder.");
        const parentId = input.parentId ?? null;
        if (parentId) ownFolder(me.id, parentId);
        if (state.folders.filter((f) => f.ownerId === me.id).length >= 500) conflict("You can have at most 500 folders.");
        if (depthOf(parentId) >= EXPLORER_DEPTH) conflict(`Folders can go ${EXPLORER_DEPTH} levels deep.`);
        assertNameFree(me.id, parentId, name);
        const folder = { id: newId("fld"), ownerId: me.id, parentId, name };
        state.folders.push(folder);
        return folderOut(me.id, folder);
      }),

    updateExplorerFolder: (id: string, patch: ExplorerFolderPatch) =>
      mockWrite((): ExplorerFolder => {
        const me = viewer();
        const folder = ownFolder(me.id, id);
        const parentId = patch.parentId === undefined ? folder.parentId : patch.parentId;
        const name = patch.name?.trim() ?? folder.name;
        if (!name) invalid("Name the folder.");
        if (parentId !== folder.parentId) {
          if (parentId) ownFolder(me.id, parentId);
          const inside = below(me.id, id);
          if (parentId && inside.includes(parentId)) invalid("A folder cannot go inside itself.");
          const deepest = Math.max(...inside.map((b) => depthOf(b) - depthOf(id))) + 1;
          if (depthOf(parentId) + deepest > EXPLORER_DEPTH) conflict(`Folders can go ${EXPLORER_DEPTH} levels deep.`);
        }
        assertNameFree(me.id, parentId, name, id);
        folder.name = name;
        folder.parentId = parentId;
        return folderOut(me.id, folder);
      }),

    deleteExplorerFolder: (id: string) =>
      mockWrite((): { folders: number; documents: number } => {
        const me = viewer();
        ownFolder(me.id, id);
        const ids = new Set(below(me.id, id));
        let documents = 0;
        for (const [k, folderId] of [...state.placements.entries()]) {
          if (k.startsWith(`${me.id}|`) && ids.has(folderId)) {
            state.placements.delete(k);
            documents += 1;
          }
        }
        state.folders = state.folders.filter((f) => !ids.has(f.id));
        return { folders: ids.size, documents };
      }),

    placeInExplorer: (input: ExplorerPlaceInput) =>
      mockWrite((): { moved: number } => {
        const me = viewer();
        if (input.folderId) ownFolder(me.id, input.folderId);
        if (input.items.length === 0) invalid("Choose at least one document.");
        const scope = explorerScope(hooks, me);
        const unique = [...new Set(input.items.map((i) => key(i.kind, i.id)))];
        if (unique.some((k) => !scope.has(k))) notFound("One of those documents");
        for (const k of unique) {
          if (input.folderId) state.placements.set(`${me.id}|${k}`, input.folderId);
          else state.placements.delete(`${me.id}|${k}`);
        }
        return { moved: unique.length };
      }),
  };
}

function sharesOf(me: Person): ExplorerShares {
  const shares: ExplorerShare[] = state.shares.filter((s) => s.ownerId === me.id).map((s) => ({ person: personRef(s.viewerId), sharedAt: s.at }));
  const candidates = sortName(fixturePeople.filter((p) => p.id !== me.id && p.status === "active" && hasLevel(me.level, p)).map((p) => personRef(p.id)));
  return { shares, candidates };
}

export function mockHubMethods(hooks: HubHooks) {
  return {
    ...mockExplorerMethods(hooks),
    categories: () =>
      mockList(
        () => {
          requireAdmin();
          return [...state.categories].sort((a, b) => a.position - b.position);
        },
        () => [] as DocumentCategory[],
      ),

    createCategory: (input: CategoryInput) =>
      mockWrite(() => {
        requireAdmin();
        const name = input.name.trim();
        if (!name) invalid("Name the category.");
        const parentId = input.parentId ?? null;
        if (parentId && liveCategory(parentId).parentId) invalid("Sub-categories go one level deep. Choose a top-level category.");
        if (state.categories.some((c) => c.name.toLowerCase() === name.toLowerCase() && c.parentId === parentId)) invalid("A category with that name already exists here.");
        const siblings = state.categories.filter((c) => c.parentId === parentId);
        const cat: DocumentCategory = { id: newId("cat"), name, parentId, position: siblings.reduce((m, c) => Math.max(m, c.position + 1), 0), retired: false };
        state.categories.push(cat);
        return cat;
      }),

    updateCategory: (id: string, patch: CategoryPatch) =>
      mockWrite(() => {
        requireAdmin();
        const cat = state.categories.find((c) => c.id === id) ?? notFound("That category");
        const name = patch.name?.trim();
        if (name && state.categories.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase() && c.parentId === cat.parentId)) invalid("A category with that name already exists here.");
        if (name) cat.name = name;
        if (patch.position !== undefined) cat.position = patch.position;
        if (patch.retired !== undefined) cat.retired = patch.retired;
        return { ...cat };
      }),

    hubItems: (query: HubItemsQuery = {}) =>
      mockList(
        (): HubItemsPage => {
          requireAdmin();
          return pageHubItems(allItems(hooks), query, today(), state.categories);
        },
        () => ({ items: [], nextCursor: null, total: 0 }),
      ),

    hubCounts: (entity: HubItemsQuery["entity"] = "all") =>
      mockList(
        (): HubCounts => {
          requireAdmin();
          return countHubItems(allItems(hooks), entity, today());
        },
        () => ({ all: 0, drafts: 0, expiring: 0, confidential: 0, archived: 0, categories: {}, people: [], tags: [] }),
      ),

    hubItem: (kind: HubItemKind, id: string) =>
      mockRead((): HubItem | LibraryItem => {
        requireAdmin();
        return kind === "library" ? libraryItem(hooks, id) : findItem(hooks, kind, id);
      }),

    updateHubItem: (ref: HubItemRef, patch: HubItemPatch) =>
      mockWrite(() => {
        requireAdmin();
        apply(hooks, findItem(hooks, ref.kind, ref.id), patch);
        return findItem(hooks, ref.kind, ref.id);
      }),

    bulkHub: (input: HubBulkInput) =>
      mockWrite((): HubBulkResult => {
        requireAdmin();
        const add = normalizeTags(input.addTags);
        const remove = new Set(normalizeTags(input.removeTags));
        let updated = 0;
        let skipped = 0;
        for (const ref of input.items) {
          const item = allItems(hooks).find((i) => i.kind === ref.kind && i.id === ref.id);
          if (!item || (input.archived !== undefined && item.kind === "issued")) {
            skipped += 1;
            continue;
          }
          const patch: HubItemPatch = {};
          if (input.categoryId && input.categoryId !== item.categoryId) patch.categoryId = input.categoryId;
          if (input.archived !== undefined && input.archived !== item.archived) patch.archived = input.archived;
          if (add.length || remove.size) patch.tags = [...item.tags.filter((t) => !remove.has(t)), ...add];
          try {
            apply(hooks, item, patch);
            updated += 1;
          } catch {
            skipped += 1;
          }
        }
        return { updated, skipped };
      }),

    createLibraryItem: (input: LibraryItemInput) =>
      mockWrite((): LibraryItem => {
        requireAdmin();
        if (!input.title.trim()) invalid("Give it a title.");
        liveCategory(input.categoryId);
        if (input.confidential && !hasLevel("superadmin")) throw new ApiError("forbidden", "Only a Superadmin can mark a file confidential.", 403);
        const now = nowIso();
        const row: LibraryRow = {
          id: newId("lib"),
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
          archived: false,
          createdAt: now,
          updatedAt: now,
          files: [],
        };
        state.library.push(row);
        state.tags.set(key("library", row.id), normalizeTags(input.tags));
        return libraryItem(hooks, row.id);
      }),

    addLibraryFile: (itemId: string, { file, ...input }: FileInput) =>
      mockWrite((): LibraryItem => {
        requireAdmin();
        findItem(hooks, "library", itemId);
        if (input.size > 25 * 1024 * 1024) invalid("Choose a file of 25 MB or less.");
        const row = state.library.find((l) => l.id === itemId) ?? notFound("That document");
        const now = nowIso();
        const hubFile: HubFile = { id: newId("fil"), ...input, version: (row.files[0]?.version ?? 0) + 1, uploadedAt: now, uploadedBy: personRef(viewer().id) };
        if (file) rememberBlob(file, hubFile.id);
        row.files.unshift(hubFile);
        row.updatedAt = now;
        return libraryItem(hooks, itemId);
      }),

    libraryFileUrl: (fileId: string, options?: FileUrlOptions) =>
      mockRead(() => {
        const owner = state.library.find((l) => l.files.some((f) => f.id === fileId));
        // Like the API: Admins and Superadmins, and Members for files of their own projects (never confidential or archived).
        const ownProject = owner ? mockProjectFilesFor(viewer().id).some((item) => item.id === owner.id) : false;
        if (!owner || (!hasLevel("admin") && !ownProject) || (owner.confidential && !hasLevel("superadmin"))) notFound("That file");
        return blobUrl(fileId, options);
      }),

    addPersonFile: ({ file, ...input }: PersonFileInput) =>
      mockWrite((): HubItem => {
        requireAdmin();
        if (input.size > 10 * 1024 * 1024) invalid("Choose a file of 10 MB or less.");
        if (input.categoryId) liveCategory(input.categoryId);
        const upload: UploadedDocument = {
          id: newId("upl"),
          title: input.title.trim(),
          kind: input.kind,
          fileName: input.fileName,
          size: input.size,
          mimeType: input.mimeType,
          uploadedAt: nowIso(),
          owner: personRef(input.personId),
        };
        if (file) rememberBlob(file, upload.id);
        hooks.addUpload(upload);
        state.meta.set(key("upload", upload.id), {
          categoryId: input.categoryId,
          entity: input.entity ?? null,
          projectId: input.projectId ?? null,
          expiresOn: input.expiresOn ?? null,
          notes: input.notes?.trim() || null,
        });
        state.tags.set(key("upload", upload.id), normalizeTags(input.tags));
        return findItem(hooks, "upload", upload.id);
      }),

    deleteLibraryItem: (id: string) =>
      mockWrite((): LibraryDeleteResult => {
        requireSuperadmin();
        const row = state.library.find((l) => l.id === id && !l.deleted) ?? notFound("That file");
        if (!row.confidential) {
          row.deleted = true;
          return { status: "deleted" };
        }
        const who = viewer();
        if (state.deletions.some((d) => d.itemId === id && d.status === "pending")) conflict("Deleting this file is already waiting for a second Superadmin to approve it.");
        if (!fixturePeople.some((p) => p.level === "superadmin" && p.status === "active" && p.id !== who.id)) {
          conflict("A confidential file needs a second Superadmin to approve its deletion, and there is no other active Superadmin. Make someone a Superadmin first.");
        }
        const request: DeletionRow = { id: newId("ldr"), itemId: id, itemTitle: row.title, requestedBy: who.id, requestedAt: nowIso(), status: "pending" };
        state.deletions.push(request);
        return { status: "requested", request: toRequest(request) };
      }),

    deletionRequests: () =>
      mockRead((): LibraryDeletionRequest[] => {
        requireSuperadmin();
        return state.deletions.filter((d) => d.status === "pending").map(toRequest);
      }),

    approveDeletion: (requestId: string) =>
      mockWrite((): void => {
        requireSuperadmin();
        const request = pendingRequest(requestId);
        if (request.requestedBy === viewer().id) throw new ApiError("forbidden", "You asked for this deletion, so a different Superadmin has to approve it.", 403);
        const row = state.library.find((l) => l.id === request.itemId && !l.deleted) ?? notFound("That file");
        row.deleted = true;
        request.status = "approved";
      }),

    declineDeletion: (requestId: string, _note?: string) =>
      mockWrite((): void => {
        requireSuperadmin();
        const request = pendingRequest(requestId);
        if (request.requestedBy === viewer().id) throw new ApiError("forbidden", "You asked for this deletion. Use Withdraw to take it back.", 403);
        request.status = "declined";
      }),

    withdrawDeletion: (requestId: string) =>
      mockWrite((): void => {
        requireSuperadmin();
        const request = pendingRequest(requestId);
        if (request.requestedBy !== viewer().id) throw new ApiError("forbidden", "Only the Superadmin who asked can withdraw this request. Decline it instead.", 403);
        request.status = "withdrawn";
      }),

    hubHistory: (kind: HubItemKind, id: string) =>
      mockRead((): HubHistoryEntry[] => {
        requireAdmin();
        const item = findItem(hooks, kind, id);
        const base: HubHistoryEntry[] =
          item.kind === "issued"
            ? [
                ...(item.status !== "draft" && item.referenceNumber ? [{ id: `${id}-issued`, at: item.date, actor: null, text: `Issued it as ${item.referenceNumber}` }] : []),
                { id: `${id}-created`, at: item.date, actor: null, text: "Created the draft" },
              ]
            : [{ id: `${id}-added`, at: item.date, actor: item.file?.uploadedBy ?? null, text: "Added it" }];
        return [...(state.history.get(key(kind, id)) ?? []), ...base];
      }),

    storage: () =>
      mockRead((): StorageUsage => {
        requireLevel("superadmin", "Only Superadmins can see storage and export files.");
        const files = storedFilesNow(hooks);
        const own = ["library_file", "person_file"].map((module) => {
          const list = files.filter((f) => f.module === module);
          return { module, label: moduleLabel(module), bytes: list.reduce((s, f) => s + f.size, 0), files: list.length };
        });
        const modules = [...OTHER_MODULES.map((m) => ({ ...m, label: moduleLabel(m.module) })), ...own].sort((a, b) => b.bytes - a.bytes);
        return {
          usedBytes: modules.reduce((s, m) => s + m.bytes, 0),
          limitBytes: STORAGE_LIMIT_BYTES,
          warnBytes: STORAGE_WARN_BYTES,
          files: modules.reduce((s, m) => s + m.files, 0),
          modules,
        };
      }),

    storedFiles: () =>
      mockRead(() => {
        requireLevel("superadmin", "Only Superadmins can see storage and export files.");
        return storedFilesNow(hooks);
      }),

    startExport: (_count: number) =>
      mockWrite(() => {
        requireLevel("superadmin", "Only Superadmins can see storage and export files.");
      }),

    storedFileUrl: (fileId: string, options?: FileUrlOptions) =>
      mockRead(() => {
        requireLevel("superadmin", "Only Superadmins can see storage and export files.");
        return blobUrl(fileId, options);
      }),

    dismissFileChanges: (uploadId: string) =>
      mockWrite(() => {
        const me = viewer();
        for (const c of state.changes) if (c.uploadId === uploadId && c.ownerId === me.id) c.dismissed = true;
      }),
  };
}
