import { schema, type Db } from "@big-brain/db";
import type {
  CreateExplorerFolderInput,
  ExplorerFile,
  ExplorerFolder,
  ExplorerFolderPatch,
  ExplorerPlaceInput,
  ExplorerShare,
  ExplorerShareOwner,
  ExplorerShares,
  ExplorerView,
  HubItem,
  PersonRef,
} from "@big-brain/types";
import { and, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, invalid, notFound } from "../../common/errors";
import { kickDispatcher, notifyItems } from "../../common/notify";
import { loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { hasLevel, isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { loadHubItems } from "./hub";

/*
 * The Documents explorer: a person's own folders over the documents they can see. A folder only files things for its
 * owner, so nothing is copied or moved and nobody else's view changes. The owner can share the explorer (read-only)
 * with people at their level or above. A shared viewer sees the folders, but opens only the documents they could open
 * themselves; the rest show as locked, without a title.
 */

type Batch = BatchItem<"sqlite">;
type Who = Pick<Viewer, "id" | "level">;
const iso = (ms: number) => new Date(ms).toISOString();
const keyOf = (kind: string, id: string) => `${kind}:${id}`;

/** The most files one folder level returns. */
const FILE_LIMIT = 300;
/** Folders one person may have, and how deep they nest. */
const MAX_FOLDERS = 500;
const MAX_DEPTH = 8;

/** The explorer page that opens somebody's shared explorer. */
const SHARE_LINK = "/documents/?explorer=";

/**
 * Every document this person can see, as the explorer files them: an Admin or Superadmin sees what the Hub shows
 * (not drafts or archived), a Member only their own letters and files.
 */
async function scopeOf(db: Db, origin: string, who: Who): Promise<Map<string, HubItem>> {
  const all = await loadHubItems(db, origin, who as Viewer);
  const admin = isAdmin(who);
  const out = new Map<string, HubItem>();
  for (const item of all) {
    if (item.archived || (item.kind === "issued" && item.status === "draft")) continue;
    if (!admin && (item.kind === "library" || item.person?.id !== who.id)) continue;
    out.set(keyOf(item.kind, item.id), item);
  }
  return out;
}

async function ownFolders(db: Db, ownerId: string) {
  return db.select().from(schema.explorerFolders).where(eq(schema.explorerFolders.ownerId, ownerId)).all();
}

async function ownFolder(db: Db, ownerId: string, id: string) {
  const row = await db
    .select()
    .from(schema.explorerFolders)
    .where(and(eq(schema.explorerFolders.id, id), eq(schema.explorerFolders.ownerId, ownerId)))
    .get();
  return row ?? notFound("That folder");
}

/** The owner of an explorer the viewer may look at: themselves, or somebody who shared it and is not above their level. */
async function explorerOwner(db: Db, viewer: Viewer, ownerId: string): Promise<Who & { name: string }> {
  if (ownerId === viewer.id) return { id: viewer.id, level: viewer.level, name: viewer.name };
  const owner = await db
    .select({ id: schema.users.id, level: schema.users.permissionLevel, name: schema.users.name, status: schema.users.status })
    .from(schema.users)
    .where(eq(schema.users.id, ownerId))
    .get();
  const share = owner
    ? await db
        .select({ ownerId: schema.explorerShares.ownerId })
        .from(schema.explorerShares)
        .where(and(eq(schema.explorerShares.ownerId, ownerId), eq(schema.explorerShares.viewerId, viewer.id)))
        .get()
    : undefined;
  // The level is checked now, not when it was shared: a demoted viewer loses the view at once.
  if (!owner || owner.status !== "active" || !share || !hasLevel(viewer, owner.level)) notFound("That explorer");
  return { id: owner.id, level: owner.level, name: owner.name };
}

/** One folder level of an explorer, with the whole folder tree. */
export async function loadExplorer(c: Context<AppEnv>, origin: string, viewer: Viewer, ownerParam: string | undefined, folderParam: string | undefined): Promise<ExplorerView> {
  const db = c.var.db;
  const owner = await explorerOwner(db, viewer, ownerParam ?? viewer.id);
  const own = owner.id === viewer.id;
  const [folders, placements, ownerScope, refs] = await Promise.all([
    ownFolders(db, owner.id),
    db.select().from(schema.explorerPlacements).where(eq(schema.explorerPlacements.ownerId, owner.id)).all(),
    scopeOf(db, origin, owner),
    loadPersonRefs(db, origin, [owner.id]),
  ]);
  const viewerScope = own ? ownerScope : await scopeOf(db, origin, viewer);
  const folderIds = new Set(folders.map((f) => f.id));
  if (folderParam && !folderIds.has(folderParam)) notFound("That folder");

  // A placement counts only while its document is still the owner's to see.
  const placed = new Map<string, string>();
  for (const p of placements) {
    const key = keyOf(p.itemKind, p.itemId);
    if (folderIds.has(p.folderId) && ownerScope.has(key)) placed.set(key, p.folderId);
  }
  const inside = new Map<string, number>();
  for (const folderId of placed.values()) inside.set(folderId, (inside.get(folderId) ?? 0) + 1);
  const children = new Map<string, number>();
  for (const f of folders) if (f.parentId) children.set(f.parentId, (children.get(f.parentId) ?? 0) + 1);

  const here = folderParam ?? null;
  const wanted = [...ownerScope.entries()]
    .filter(([key]) => (placed.get(key) ?? null) === here)
    .map(([, item]) => item)
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
  const files: ExplorerFile[] = wanted.slice(0, FILE_LIMIT).map((item) => {
    const open = viewerScope.has(keyOf(item.kind, item.id));
    return { kind: item.kind, id: item.id, locked: !open, item: open ? item : null };
  });

  if (!own && here === null) {
    // Opening somebody's explorer is recorded once, at its top level (opening each of their files is recorded as well).
    await auditInsert(db, c, { actorId: viewer.id, action: "document.explorer_viewed", target: { type: "person", id: owner.id, label: owner.name }, details: "Opened a shared explorer" });
  }

  const tree: ExplorerFolder[] = folders
    .map((f) => ({ id: f.id, parentId: f.parentId, name: f.name, itemCount: inside.get(f.id) ?? 0, folderCount: children.get(f.id) ?? 0 }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  return { owner: refOrPlaceholder(refs, owner.id), readOnly: !own, folders: tree, folderId: here, files, total: wanted.length };
}

// ---------- Folders (the owner only) ----------

function depthOf(folders: { id: string; parentId: string | null }[], id: string | null): number {
  const parent = new Map(folders.map((f) => [f.id, f.parentId]));
  let depth = 0;
  for (let at = id; at; at = parent.get(at) ?? null) {
    depth += 1;
    if (depth > 64) break;
  }
  return depth;
}

function descendantsOf(folders: { id: string; parentId: string | null }[], id: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length; i += 1) for (const f of folders) if (f.parentId === out[i]) out.push(f.id);
  return out;
}

function assertNameFree(folders: { id: string; parentId: string | null; name: string }[], parentId: string | null, name: string, exceptId?: string) {
  const same = name.toLowerCase();
  if (folders.some((f) => f.id !== exceptId && f.parentId === parentId && f.name.toLowerCase() === same)) conflict(`There is already a folder called "${name}" here.`);
}

export async function createFolder(db: Db, viewer: Viewer, input: CreateExplorerFolderInput): Promise<ExplorerFolder> {
  const folders = await ownFolders(db, viewer.id);
  const parentId = input.parentId ?? null;
  if (parentId && !folders.some((f) => f.id === parentId)) notFound("That folder");
  if (folders.length >= MAX_FOLDERS) conflict(`You can have at most ${MAX_FOLDERS} folders.`);
  if (depthOf(folders, parentId) >= MAX_DEPTH) conflict(`Folders can go ${MAX_DEPTH} levels deep.`);
  const name = input.name.trim();
  assertNameFree(folders, parentId, name);
  const now = Date.now();
  const id = newId("fld", now);
  await db.insert(schema.explorerFolders).values({ id, ownerId: viewer.id, parentId, name, createdAt: now, updatedAt: now });
  return { id, parentId, name, itemCount: 0, folderCount: 0 };
}

export async function updateFolder(db: Db, viewer: Viewer, id: string, patch: ExplorerFolderPatch): Promise<ExplorerFolder> {
  const folders = await ownFolders(db, viewer.id);
  const folder = folders.find((f) => f.id === id);
  if (!folder) notFound("That folder");
  const parentId = patch.parentId === undefined ? folder.parentId : patch.parentId;
  const name = patch.name?.trim() ?? folder.name;
  if (parentId !== folder.parentId) {
    if (parentId && !folders.some((f) => f.id === parentId)) notFound("That folder");
    const below = descendantsOf(folders, id);
    if (parentId && below.includes(parentId)) invalid("A folder cannot go inside itself.");
    // The deepest folder under this one, counted from the new parent.
    const deepest = Math.max(...below.map((b) => depthOf(folders, b) - depthOf(folders, id))) + 1;
    if (depthOf(folders, parentId) + deepest > MAX_DEPTH) conflict(`Folders can go ${MAX_DEPTH} levels deep.`);
  }
  assertNameFree(folders, parentId, name, id);
  await db.update(schema.explorerFolders).set({ name, parentId, updatedAt: Date.now() }).where(eq(schema.explorerFolders.id, id));
  const count = await db.select({ id: schema.explorerPlacements.itemId }).from(schema.explorerPlacements).where(eq(schema.explorerPlacements.folderId, id)).all();
  return { id, parentId, name, itemCount: count.length, folderCount: folders.filter((f) => f.parentId === id).length };
}

/** Deletes the folder and the folders inside it. Their documents are not touched: they go back to the top level. */
export async function deleteFolder(db: Db, viewer: Viewer, id: string): Promise<{ folders: number; documents: number }> {
  const folders = await ownFolders(db, viewer.id);
  if (!folders.some((f) => f.id === id)) notFound("That folder");
  const ids = descendantsOf(folders, id);
  const held = await db
    .select({ id: schema.explorerPlacements.itemId })
    .from(schema.explorerPlacements)
    .where(and(eq(schema.explorerPlacements.ownerId, viewer.id), inArray(schema.explorerPlacements.folderId, ids)))
    .all();
  await db.batch([
    db.delete(schema.explorerPlacements).where(and(eq(schema.explorerPlacements.ownerId, viewer.id), inArray(schema.explorerPlacements.folderId, ids))),
    db.delete(schema.explorerFolders).where(and(eq(schema.explorerFolders.ownerId, viewer.id), inArray(schema.explorerFolders.id, ids))),
  ]);
  return { folders: ids.length, documents: held.length };
}

/** Files documents into a folder, or back to the top level with `folderId: null`. Only documents the viewer can see. */
export async function placeItems(db: Db, origin: string, viewer: Viewer, input: ExplorerPlaceInput): Promise<{ moved: number }> {
  if (input.folderId) await ownFolder(db, viewer.id, input.folderId);
  const scope = await scopeOf(db, origin, viewer);
  const unique = [...new Map(input.items.map((i) => [keyOf(i.kind, i.id), i])).values()];
  if (unique.some((i) => !scope.has(keyOf(i.kind, i.id)))) notFound("One of those documents");
  const statements: Batch[] = unique.map((i) =>
    input.folderId
      ? db
          .insert(schema.explorerPlacements)
          .values({ ownerId: viewer.id, itemKind: i.kind, itemId: i.id, folderId: input.folderId })
          .onConflictDoUpdate({ target: [schema.explorerPlacements.ownerId, schema.explorerPlacements.itemKind, schema.explorerPlacements.itemId], set: { folderId: input.folderId } })
      : db
          .delete(schema.explorerPlacements)
          .where(and(eq(schema.explorerPlacements.ownerId, viewer.id), eq(schema.explorerPlacements.itemKind, i.kind), eq(schema.explorerPlacements.itemId, i.id))),
  );
  if (statements.length) await db.batch(statements as [Batch, ...Batch[]]);
  return { moved: unique.length };
}

// ---------- Sharing ----------

async function activePeople(db: Db, origin: string, ids: string[]): Promise<Map<string, PersonRef>> {
  return loadPersonRefs(db, origin, ids);
}

/** Who the viewer shares with, and who they may add: active people at their level or above. */
export async function loadShares(db: Db, origin: string, viewer: Viewer): Promise<ExplorerShares> {
  const [rows, people] = await Promise.all([
    db.select().from(schema.explorerShares).where(eq(schema.explorerShares.ownerId, viewer.id)).all(),
    db.select({ id: schema.users.id, level: schema.users.permissionLevel }).from(schema.users).where(eq(schema.users.status, "active")).all(),
  ]);
  const candidateIds = people.filter((p) => p.id !== viewer.id && hasLevel(p, viewer.level)).map((p) => p.id);
  const refs = await activePeople(db, origin, [...new Set([...candidateIds, ...rows.map((r) => r.viewerId)])]);
  const shares: ExplorerShare[] = rows.filter((r) => refs.has(r.viewerId)).map((r) => ({ person: refOrPlaceholder(refs, r.viewerId), sharedAt: iso(r.createdAt) }));
  const candidates = candidateIds.map((id) => refOrPlaceholder(refs, id)).sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  return { shares, candidates };
}

/** Replaces the people the viewer shares with. Newly added people are told; removed people just lose the view. */
export async function setShares(c: Context<AppEnv>, origin: string, viewer: Viewer, userIds: string[]): Promise<ExplorerShares> {
  const db = c.var.db;
  const wanted = [...new Set(userIds)].filter((id) => id !== viewer.id);
  const people = wanted.length
    ? await db
        .select({ id: schema.users.id, name: schema.users.name, level: schema.users.permissionLevel, status: schema.users.status })
        .from(schema.users)
        .where(inArray(schema.users.id, wanted))
        .all()
    : [];
  for (const id of wanted) {
    const person = people.find((p) => p.id === id);
    if (!person || person.status !== "active") notFound("That person");
    if (!hasLevel(person, viewer.level)) invalid(`${person.name} cannot see your explorer. It can be shared only with people at your level or above.`);
  }
  const current = await db.select().from(schema.explorerShares).where(eq(schema.explorerShares.ownerId, viewer.id)).all();
  const had = new Set(current.map((r) => r.viewerId));
  const add = wanted.filter((id) => !had.has(id));
  const remove = current.map((r) => r.viewerId).filter((id) => !wanted.includes(id));
  if (add.length || remove.length) {
    const now = Date.now();
    const names = new Map(people.map((p) => [p.id, p.name]));
    const gone = remove.length ? await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, remove)).all() : [];
    const notices = await notifyItems(db, c.env, {
      recipientIds: add,
      kind: "explorer_shared",
      title: `${viewer.name} shared their documents explorer with you`,
      body: "You can look through their folders. Documents you could not open yourself stay locked.",
      link: `${SHARE_LINK}${viewer.id}`,
      actorId: viewer.id,
    });
    const said = [
      ...(add.length ? [`Shared with ${add.map((id) => names.get(id) ?? id).join(", ")}`] : []),
      ...(remove.length ? [`Stopped sharing with ${gone.map((g) => g.name).join(", ") || `${remove.length} people`}`] : []),
    ].join(". ");
    await db.batch([
      ...(remove.length ? [db.delete(schema.explorerShares).where(and(eq(schema.explorerShares.ownerId, viewer.id), inArray(schema.explorerShares.viewerId, remove)))] : []),
      ...add.map((id) => db.insert(schema.explorerShares).values({ ownerId: viewer.id, viewerId: id, createdAt: now }).onConflictDoNothing()),
      auditInsert(db, c, { actorId: viewer.id, action: "document.explorer_shared", target: { type: "person", id: viewer.id, label: viewer.name }, details: said }),
      ...notices,
    ] as [Batch, ...Batch[]]);
    kickDispatcher(c.env, c.executionCtx);
  }
  return loadShares(db, origin, viewer);
}

/** People who shared their explorer with the viewer and are still at or below the viewer's level. */
export async function sharedWithMe(db: Db, origin: string, viewer: Viewer): Promise<ExplorerShareOwner[]> {
  const rows = await db.select().from(schema.explorerShares).where(eq(schema.explorerShares.viewerId, viewer.id)).all();
  if (rows.length === 0) return [];
  const owners = await db
    .select({ id: schema.users.id, level: schema.users.permissionLevel, status: schema.users.status })
    .from(schema.users)
    .where(inArray(schema.users.id, rows.map((r) => r.ownerId)))
    .all();
  const valid = new Set(owners.filter((o) => o.status === "active" && hasLevel(viewer, o.level)).map((o) => o.id));
  const refs = await activePeople(db, origin, [...valid]);
  return rows
    .filter((r) => valid.has(r.ownerId))
    .map((r) => ({ person: refOrPlaceholder(refs, r.ownerId), sharedAt: iso(r.createdAt) }))
    .sort((a, b) => a.person.name.localeCompare(b.person.name, undefined, { sensitivity: "base" }));
}
