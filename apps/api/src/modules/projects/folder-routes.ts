import { schema, type Db } from "@big-brain/db";
import type { HubItem, ProjectExplorerEntry, ProjectExplorerView, ProjectFolder, ProjectFolderDeleted } from "@big-brain/types";
import { projectExplorerQuery, projectFolderBody, projectFolderDeleteQuery, projectFolderPatch, projectPlaceBody } from "@big-brain/validation";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import { auditInsert } from "../../common/audit";
import { conflict, forbidden, invalid, notFound } from "../../common/errors";
import { isAdmin } from "../../common/permissions";
import { parseBody, parseQuery } from "../../common/validate";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { projectDocuments } from "../documents/service";
import { projectActivity } from "./chat-activity";
import { ctx } from "./context";
import { views, type ProjectFileRow } from "./file-routes";
import { assertNameFree, depthOf, descendantsOf, ENTRY_LIMIT, folderOf, foldersOf, MAX_DEPTH, MAX_FOLDERS, placeStatement, type FolderRow } from "./folders";
import { activityItems } from "./history";
import { assertEditable, projectAccess } from "./service";
import { chunks, runBatch } from "./util";

/*
 * The Files tab's folders, shared by the whole project (folders.ts has the rules). Everyone who sees the project
 * sees them; anyone who can edit it makes, renames, moves and deletes folders and files things into them. The
 * project's documents (organisation files from the Documents page linked to it) can be filed here too: that changes
 * nothing on the Documents page, and deleting a folder never deletes one of them.
 */
export const routes = new Hono<AppEnv>();

type Batch = BatchItem<"sqlite">;
/** Keeps every IN list under D1's 100 bound parameters, with room for the other conditions. */
const IN_CHUNK = 80;
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });
const keyOf = (kind: string, id: string) => `${kind}:${id}`;

async function liveFiles(db: Db, projectId: string): Promise<ProjectFileRow[]> {
  return db
    .select()
    .from(schema.projectFiles)
    .where(and(eq(schema.projectFiles.projectId, projectId), isNull(schema.projectFiles.deletedAt)))
    .orderBy(desc(schema.projectFiles.uploadedAt), sql`${schema.projectFiles}.rowid desc`)
    .all();
}

async function placementsOf(db: Db, projectId: string) {
  return db.select().from(schema.projectFolderItems).where(eq(schema.projectFolderItems.projectId, projectId)).all();
}

function folderView(f: FolderRow, counts: { files: number; documents: number }, folderCount: number): ProjectFolder {
  return { id: f.id, parentId: f.parentId, name: f.name, itemCount: counts.files + counts.documents, folderCount, fileCount: counts.files, documentCount: counts.documents };
}

/** One folder level of the Files tab: its files and documents by name, with the project's whole folder tree. */
routes.get("/v1/projects/:id/explorer", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  const query = parseQuery(c, projectExplorerQuery);
  const [folders, placements, files, documents] = await Promise.all([
    foldersOf(db, access.projectId),
    placementsOf(db, access.projectId),
    liveFiles(db, access.projectId),
    projectDocuments(db, origin, viewer, access.projectId),
  ]);
  const folderIds = new Set(folders.map((f) => f.id));
  if (query.folder && !folderIds.has(query.folder)) notFound("That folder");

  // A placement counts while its folder and its file or document are still there.
  const live = new Set([...files.map((f) => keyOf("file", f.id)), ...documents.map((d) => keyOf("document", d.id))]);
  const placed = new Map<string, string>();
  const counts = new Map<string, { files: number; documents: number }>();
  for (const p of placements) {
    const key = keyOf(p.itemKind, p.itemId);
    if (!folderIds.has(p.folderId) || !live.has(key)) continue;
    placed.set(key, p.folderId);
    const count = counts.get(p.folderId) ?? { files: 0, documents: 0 };
    if (p.itemKind === "file") count.files += 1;
    else count.documents += 1;
    counts.set(p.folderId, count);
  }
  const children = new Map<string, number>();
  for (const f of folders) if (f.parentId) children.set(f.parentId, (children.get(f.parentId) ?? 0) + 1);

  const here = query.folder ?? null;
  const at = (kind: string, id: string) => (placed.get(keyOf(kind, id)) ?? null) === here;
  const wanted: ({ kind: "file"; name: string; row: ProjectFileRow } | { kind: "document"; name: string; item: HubItem })[] = [
    ...files.filter((f) => at("file", f.id)).map((row) => ({ kind: "file" as const, name: row.name, row })),
    ...documents.filter((d) => at("document", d.id)).map((item) => ({ kind: "document" as const, name: item.title, item })),
  ].sort((a, b) => byName(a.name, b.name));
  const shown = wanted.slice(0, ENTRY_LIMIT);
  const fileRows = shown.flatMap((e) => (e.kind === "file" ? [e.row] : []));
  const fileViews = new Map((await views(db, origin, viewer, access, fileRows)).map((f) => [f.id, f]));
  const entries: ProjectExplorerEntry[] = shown.flatMap((e): ProjectExplorerEntry[] => {
    if (e.kind === "document") return [{ kind: "document", id: e.item.id, document: e.item }];
    const file = fileViews.get(e.row.id);
    return file ? [{ kind: "file", id: file.id, file }] : [];
  });

  const tree = folders.map((f) => folderView(f, counts.get(f.id) ?? { files: 0, documents: 0 }, children.get(f.id) ?? 0)).sort((a, b) => byName(a.name, b.name));
  const view: ProjectExplorerView = { folders: tree, folderId: here, entries, total: wanted.length };
  return c.json(view);
});

/** The project's documents from the Documents page, newest first: for the Files tab's table. */
routes.get("/v1/projects/:id/documents", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  const items = (await projectDocuments(db, origin, viewer, access.projectId)).sort((a, b) => b.date.localeCompare(a.date));
  return c.json({ items, nextCursor: null });
});

/** What sits directly in one folder now, for a folder sent back after a change. */
async function countsIn(db: Db, projectId: string, folderId: string) {
  const rows = await db
    .select({ kind: schema.projectFolderItems.itemKind })
    .from(schema.projectFolderItems)
    .where(and(eq(schema.projectFolderItems.projectId, projectId), eq(schema.projectFolderItems.folderId, folderId)))
    .all();
  return { files: rows.filter((r) => r.kind === "file").length, documents: rows.filter((r) => r.kind === "document").length };
}

/** Makes a folder at the top level or inside another one. Anyone who can edit the project. */
routes.post("/v1/projects/:id/folders", async (c) => {
  const { db, viewer } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertEditable(access);
  const input = await parseBody(c, projectFolderBody);
  const folders = await foldersOf(db, access.projectId);
  const parentId = input.parentId ?? null;
  if (parentId && !folders.some((f) => f.id === parentId)) notFound("That folder");
  if (folders.length >= MAX_FOLDERS) conflict(`A project can have at most ${MAX_FOLDERS} folders.`);
  if (depthOf(folders, parentId) >= MAX_DEPTH) conflict(`Folders can go ${MAX_DEPTH} levels deep.`);
  const name = input.name.trim();
  assertNameFree(folders, parentId, name);
  const now = Date.now();
  const row: FolderRow = { id: newId("pfd", now), projectId: access.projectId, parentId, name, createdBy: viewer.id, createdAt: now, updatedAt: now, deletedAt: null, deletedBy: null };
  await db.insert(schema.projectFolders).values(row);
  return c.json(folderView(row, { files: 0, documents: 0 }, 0), 201);
});

/** Renames a folder or moves it (with what is inside it). Anyone who can edit the project. */
routes.patch("/v1/projects/:id/folders/:folderId", async (c) => {
  const { db, viewer } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertEditable(access);
  const patch = await parseBody(c, projectFolderPatch);
  const folders = await foldersOf(db, access.projectId);
  const folder = folders.find((f) => f.id === c.req.param("folderId")) ?? notFound("That folder");
  const parentId = patch.parentId === undefined ? folder.parentId : patch.parentId;
  const name = patch.name?.trim() ?? folder.name;
  if (parentId !== folder.parentId) {
    if (parentId && !folders.some((f) => f.id === parentId)) notFound("That folder");
    const below = descendantsOf(folders, folder.id);
    if (parentId && below.includes(parentId)) invalid("A folder cannot go inside itself.");
    // The deepest folder under this one, counted from the new parent.
    const deepest = Math.max(...below.map((b) => depthOf(folders, b) - depthOf(folders, folder.id))) + 1;
    if (depthOf(folders, parentId) + deepest > MAX_DEPTH) conflict(`Folders can go ${MAX_DEPTH} levels deep.`);
  }
  assertNameFree(folders, parentId, name, folder.id);
  const now = Date.now();
  await db.update(schema.projectFolders).set({ name, parentId, updatedAt: now }).where(eq(schema.projectFolders.id, folder.id));
  const next: FolderRow = { ...folder, name, parentId, updatedAt: now };
  return c.json(folderView(next, await countsIn(db, access.projectId, folder.id), folders.filter((f) => f.parentId === folder.id).length));
});

/**
 * Deletes a folder and the folders inside it. Project files in them are deleted too (soft, and taken off their
 * cards), but only when the request says so (`?files=delete`) and the viewer may delete every one of them. Project
 * documents in them are never deleted: they go back to the top level. Deleting files is audited.
 */
routes.delete("/v1/projects/:id/folders/:folderId", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertEditable(access);
  const { files: confirm } = parseQuery(c, projectFolderDeleteQuery);
  const folders = await foldersOf(db, access.projectId);
  const folder = folders.find((f) => f.id === c.req.param("folderId")) ?? notFound("That folder");
  const ids = descendantsOf(folders, folder.id);

  const placed = (
    await Promise.all(
      chunks(ids, IN_CHUNK).map((part) =>
        db
          .select()
          .from(schema.projectFolderItems)
          .where(and(eq(schema.projectFolderItems.projectId, access.projectId), inArray(schema.projectFolderItems.folderId, part)))
          .all(),
      ),
    )
  ).flat();
  const fileIds = placed.filter((p) => p.itemKind === "file").map((p) => p.itemId);
  // Count only the documents this viewer can see (a confidential one is a Superadmin's to know about).
  const visible = new Set((await projectDocuments(db, origin, viewer, access.projectId)).map((d) => d.id));
  const documents = placed.filter((p) => p.itemKind === "document" && visible.has(p.itemId)).length;
  const files = (
    await Promise.all(
      chunks(fileIds, IN_CHUNK).map((part) =>
        db
          .select()
          .from(schema.projectFiles)
          .where(and(eq(schema.projectFiles.projectId, access.projectId), isNull(schema.projectFiles.deletedAt), inArray(schema.projectFiles.id, part)))
          .all(),
      ),
    )
  ).flat();

  if (files.length > 0 && confirm !== "delete") {
    conflict(`"${folder.name}" holds ${files.length} ${files.length === 1 ? "file" : "files"}. Confirm to delete ${files.length === 1 ? "it" : "them"} with the folder.`);
  }
  const theirs = files.filter((f) => f.uploadedBy !== viewer.id && !isAdmin(viewer));
  if (theirs.length > 0) {
    forbidden(
      `${theirs.length === files.length ? "The" : `${theirs.length} of the`} files in "${folder.name}" were uploaded by other people. Only they, Admins and Superadmins can delete them. Move them out of the folder first.`,
    );
  }

  const links = (
    await Promise.all(
      chunks(
        files.map((f) => f.id),
        IN_CHUNK,
      ).map((part) =>
        db
          .select({ id: schema.cardAttachments.id, cardId: schema.cardAttachments.cardId, fileId: schema.cardAttachments.projectFileId, ref: schema.cards.reference })
          .from(schema.cardAttachments)
          .innerJoin(schema.cards, eq(schema.cards.id, schema.cardAttachments.cardId))
          .where(and(inArray(schema.cardAttachments.projectFileId, part), isNull(schema.cardAttachments.deletedAt)))
          .all(),
      ),
    )
  ).flat();

  const now = Date.now();
  const items: Batch[] = [
    ...chunks(
      files.map((f) => f.id),
      IN_CHUNK,
    ).map((part) => db.update(schema.projectFiles).set({ deletedAt: now, deletedBy: viewer.id }).where(inArray(schema.projectFiles.id, part))),
    ...chunks(
      links.map((l) => l.id),
      IN_CHUNK,
    ).map((part) => db.update(schema.cardAttachments).set({ deletedAt: now }).where(inArray(schema.cardAttachments.id, part))),
    ...chunks(ids, IN_CHUNK).map((part) => db.delete(schema.projectFolderItems).where(and(eq(schema.projectFolderItems.projectId, access.projectId), inArray(schema.projectFolderItems.folderId, part)))),
    ...chunks(ids, IN_CHUNK).map((part) => db.update(schema.projectFolders).set({ deletedAt: now, deletedBy: viewer.id }).where(and(eq(schema.projectFolders.projectId, access.projectId), inArray(schema.projectFolders.id, part)))),
  ];
  if (files.length > 0) {
    const names = files.map((f) => f.name);
    const refs = [...new Set(links.map((l) => l.ref))];
    const listed = names.length > 10 ? `${names.slice(0, 10).join(", ")} and ${names.length - 10} more` : names.join(", ");
    items.push(
      auditInsert(db, c, {
        actorId: viewer.id,
        action: "project.folder_deleted",
        target: { type: "project_folder", id: folder.id, label: folder.name },
        details: `Deleted the folder "${folder.name}" from ${access.name} with ${files.length} ${files.length === 1 ? "file" : "files"}: ${listed}${refs.length > 0 ? `. They came off ${refs.length === 1 ? "card" : "cards"} ${refs.join(", ")}` : ""}`,
        metadata: { projectId: access.projectId, folderIds: ids, projectFileIds: files.map((f) => f.id), cardIds: [...new Set(links.map((l) => l.cardId))] },
      }),
      ...activityItems(db, {
        projectId: access.projectId,
        actorId: viewer.id,
        now,
        events: [{ kind: "file_deleted", summary: `deleted the folder ${folder.name} and ${files.length === 1 ? `the file ${names[0]}` : `${files.length} files`} in it` }],
      }),
    );
    // Each card a file sat on shows the change in its history.
    const nameOf = new Map(files.map((f) => [f.id, f.name]));
    const byCard = new Map<string, string[]>();
    for (const l of links) byCard.set(l.cardId, [...(byCard.get(l.cardId) ?? []), nameOf.get(l.fileId ?? "") ?? "a file"]);
    for (const [cardId, gone] of byCard) {
      items.push(
        ...activityItems(db, {
          projectId: access.projectId,
          cardId,
          actorId: viewer.id,
          now,
          events: [{ kind: "attachment_removed", summary: `removed ${gone.join(", ")} (deleted with the folder ${folder.name})` }],
        }),
      );
    }
  }
  await runBatch(db, items);
  if (files.length > 0) {
    await projectActivity(c, viewer, access.projectId, `deleted the folder ${folder.name} from Files with ${files.length === 1 ? `the file ${files[0]?.name}` : `${files.length} files`} in it`);
  }
  const out: ProjectFolderDeleted = { folders: ids.length, files: files.length, documents };
  return c.json(out);
});

/** Files project files and documents into a folder, or back to the top level with `folderId: null`. */
routes.post("/v1/projects/:id/explorer/place", async (c) => {
  const { db, viewer, origin } = ctx(c);
  const access = await projectAccess(db, viewer, c.req.param("id"));
  assertEditable(access);
  const input = await parseBody(c, projectPlaceBody);
  if (input.folderId) await folderOf(db, access.projectId, input.folderId);
  const unique = [...new Map(input.items.map((i) => [keyOf(i.kind, i.id), i])).values()];
  const fileIds = unique.filter((i) => i.kind === "file").map((i) => i.id);
  const wantsDocuments = unique.some((i) => i.kind === "document");
  const [files, documents] = await Promise.all([
    Promise.all(
      chunks(fileIds, IN_CHUNK).map((part) =>
        db
          .select({ id: schema.projectFiles.id })
          .from(schema.projectFiles)
          .where(and(eq(schema.projectFiles.projectId, access.projectId), isNull(schema.projectFiles.deletedAt), inArray(schema.projectFiles.id, part)))
          .all(),
      ),
    ).then((parts) => new Set(parts.flat().map((r) => r.id))),
    wantsDocuments ? projectDocuments(db, origin, viewer, access.projectId).then((list) => new Set(list.map((d) => d.id))) : Promise.resolve(new Set<string>()),
  ]);
  if (unique.some((i) => !(i.kind === "file" ? files : documents).has(i.id))) notFound("One of those files");
  await runBatch(
    db,
    unique.map((i) => placeStatement(db, access.projectId, i.kind, i.id, input.folderId)),
  );
  return c.json({ moved: unique.length });
});
