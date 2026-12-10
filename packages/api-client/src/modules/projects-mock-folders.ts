import type {
  CreateProjectFolderInput,
  HubItem,
  ProjectExplorerEntry,
  ProjectExplorerView,
  ProjectFolder,
  ProjectFolderDeleted,
  ProjectFolderPatch,
  ProjectPlaceInput,
} from "@big-brain/types";
import { ApiError } from "../errors";
import { conflict, invalid, notFound, nowIso } from "../mock/transport";
import { mockProjectDocuments } from "./documents-hub-mock";
import { type ProjectFolderRow, type ProjectFileRow, db, nextId } from "./projects-mock-data";
import { canDeleteFile, projectFileView } from "./projects-mock-cards";
import { projectRow, requireEdit, requireSee } from "./projects-mock-views";
import { record } from "./projects-mock-writes";

// The Files tab's folders, shared by the project (same rules as apps/api/src/modules/projects/folder-routes.ts).

const MAX_DEPTH = 8;
const MAX_FOLDERS = 500;
const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });
const slot = (projectId: string, kind: string, id: string) => `${projectId}|${kind}:${id}`;

const foldersOf = (projectId: string) => db().folders.filter((f) => f.projectId === projectId);
const folderOf = (projectId: string, id: string) => db().folders.find((f) => f.id === id && f.projectId === projectId) ?? notFound("That folder");
const liveFiles = (projectId: string) => db().files.filter((f) => f.projectId === projectId && !f.deletedAt);

function depthOf(id: string | null): number {
  let depth = 0;
  for (let at = id; at; at = db().folders.find((f) => f.id === at)?.parentId ?? null) depth += 1;
  return depth;
}

function below(projectId: string, id: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length; i += 1) for (const f of foldersOf(projectId)) if (f.parentId === out[i]) out.push(f.id);
  return out;
}

function assertNameFree(projectId: string, parentId: string | null, name: string, exceptId?: string) {
  if (foldersOf(projectId).some((f) => f.id !== exceptId && f.parentId === parentId && f.name.toLowerCase() === name.toLowerCase())) {
    conflict(`There is already a folder called "${name}" here.`);
  }
}

/** Where each live file and document of the project sits, and how many each folder holds directly. */
function layout(projectId: string, documents: HubItem[]) {
  const live = new Set([...liveFiles(projectId).map((f) => `file:${f.id}`), ...documents.map((d) => `document:${d.id}`)]);
  const folderIds = new Set(foldersOf(projectId).map((f) => f.id));
  const placed = new Map<string, string>();
  const counts = new Map<string, { files: number; documents: number }>();
  for (const [k, folderId] of db().placements) {
    if (!k.startsWith(`${projectId}|`)) continue;
    const item = k.slice(projectId.length + 1);
    if (!live.has(item) || !folderIds.has(folderId)) continue;
    placed.set(item, folderId);
    const count = counts.get(folderId) ?? { files: 0, documents: 0 };
    if (item.startsWith("file:")) count.files += 1;
    else count.documents += 1;
    counts.set(folderId, count);
  }
  return { placed, counts };
}

function folderView(f: ProjectFolderRow, counts: Map<string, { files: number; documents: number }>): ProjectFolder {
  const c = counts.get(f.id) ?? { files: 0, documents: 0 };
  return {
    id: f.id,
    parentId: f.parentId,
    name: f.name,
    itemCount: c.files + c.documents,
    folderCount: foldersOf(f.projectId).filter((x) => x.parentId === f.id).length,
    fileCount: c.files,
    documentCount: c.documents,
  };
}

export function projectExplorer(projectId: string, folderId: string | null = null): ProjectExplorerView {
  const p = projectRow(projectId);
  requireSee(p);
  if (folderId) folderOf(p.id, folderId);
  const documents = mockProjectDocuments(p.id);
  const { placed, counts } = layout(p.id, documents);
  const here = (key: string) => (placed.get(key) ?? null) === folderId;
  const wanted: (ProjectExplorerEntry & { name: string })[] = [
    ...liveFiles(p.id)
      .filter((f) => here(`file:${f.id}`))
      .map((f) => ({ kind: "file" as const, id: f.id, file: projectFileView(p, f), name: f.name })),
    ...documents.filter((d) => here(`document:${d.id}`)).map((d) => ({ kind: "document" as const, id: d.id, document: d, name: d.title })),
  ].sort((a, b) => byName(a.name, b.name));
  return {
    folders: foldersOf(p.id)
      .map((f) => folderView(f, counts))
      .sort((a, b) => byName(a.name, b.name)),
    folderId,
    entries: wanted.slice(0, 300).map(({ name: _name, ...entry }) => entry as ProjectExplorerEntry),
    total: wanted.length,
  };
}

export function createProjectFolder(projectId: string, input: CreateProjectFolderInput): ProjectFolder {
  const p = projectRow(projectId);
  requireEdit(p);
  const name = input.name.trim();
  if (!name) invalid("Name the folder.");
  if (name.length > 80) invalid("Keep the name under 80 characters.");
  const parentId = input.parentId ?? null;
  if (parentId) folderOf(p.id, parentId);
  if (foldersOf(p.id).length >= MAX_FOLDERS) conflict(`A project can have at most ${MAX_FOLDERS} folders.`);
  if (depthOf(parentId) >= MAX_DEPTH) conflict(`Folders can go ${MAX_DEPTH} levels deep.`);
  assertNameFree(p.id, parentId, name);
  const row: ProjectFolderRow = { id: nextId("pfd"), projectId: p.id, parentId, name };
  db().folders.push(row);
  return folderView(row, new Map());
}

export function updateProjectFolder(projectId: string, folderId: string, patch: ProjectFolderPatch): ProjectFolder {
  const p = projectRow(projectId);
  requireEdit(p);
  const folder = folderOf(p.id, folderId);
  const parentId = patch.parentId === undefined ? folder.parentId : patch.parentId;
  const name = patch.name?.trim() ?? folder.name;
  if (!name) invalid("Name the folder.");
  if (parentId !== folder.parentId) {
    if (parentId) folderOf(p.id, parentId);
    const inside = below(p.id, folder.id);
    if (parentId && inside.includes(parentId)) invalid("A folder cannot go inside itself.");
    const deepest = Math.max(...inside.map((b) => depthOf(b) - depthOf(folder.id))) + 1;
    if (depthOf(parentId) + deepest > MAX_DEPTH) conflict(`Folders can go ${MAX_DEPTH} levels deep.`);
  }
  assertNameFree(p.id, parentId, name, folder.id);
  folder.name = name;
  folder.parentId = parentId;
  return folderView(folder, layout(p.id, mockProjectDocuments(p.id)).counts);
}

export function deleteProjectFolder(projectId: string, folderId: string, deleteFiles = false): ProjectFolderDeleted {
  const p = projectRow(projectId);
  requireEdit(p);
  const folder = folderOf(p.id, folderId);
  const ids = new Set(below(p.id, folder.id));
  const inside = [...db().placements.entries()].filter(([k, f]) => k.startsWith(`${p.id}|`) && ids.has(f)).map(([k]) => k.slice(p.id.length + 1));
  const files: ProjectFileRow[] = liveFiles(p.id).filter((f) => inside.includes(`file:${f.id}`));
  const visible = new Set(mockProjectDocuments(p.id).map((d) => `document:${d.id}`));
  const documents = inside.filter((k) => visible.has(k)).length;
  if (files.length > 0 && !deleteFiles) conflict(`"${folder.name}" holds ${files.length} ${files.length === 1 ? "file" : "files"}. Confirm to delete ${files.length === 1 ? "it" : "them"} with the folder.`);
  const theirs = files.filter((f) => !canDeleteFile(f));
  if (theirs.length > 0) {
    throw new ApiError(
      "forbidden",
      `${theirs.length === files.length ? "The" : `${theirs.length} of the`} files in "${folder.name}" were uploaded by other people. Only they, Admins and Superadmins can delete them. Move them out of the folder first.`,
      403,
    );
  }
  const now = nowIso();
  for (const f of files) {
    f.deletedAt = now;
    for (const card of db().cards.filter((c) => c.projectId === p.id)) {
      const before = card.attachments.length;
      card.attachments = card.attachments.filter((a) => a.projectFileId !== f.id);
      if (card.attachments.length !== before) record(p, "attachment_removed", `removed ${f.name} (deleted with the folder ${folder.name})`, card);
    }
  }
  for (const k of inside) db().placements.delete(`${p.id}|${k}`);
  db().folders = db().folders.filter((f) => !ids.has(f.id));
  if (files.length > 0) record(p, "file_deleted", `deleted the folder ${folder.name} and ${files.length === 1 ? `the file ${files[0]?.name}` : `${files.length} files`} in it`);
  return { folders: ids.size, files: files.length, documents };
}

export function placeInProjectFolder(projectId: string, input: ProjectPlaceInput): { moved: number } {
  const p = projectRow(projectId);
  requireEdit(p);
  if (input.items.length === 0) invalid("Choose at least one file.");
  if (input.folderId) folderOf(p.id, input.folderId);
  const files = new Set(liveFiles(p.id).map((f) => f.id));
  const documents = new Set(mockProjectDocuments(p.id).map((d) => d.id));
  const unique = [...new Map(input.items.map((i) => [`${i.kind}:${i.id}`, i])).values()];
  if (unique.some((i) => !(i.kind === "file" ? files : documents).has(i.id))) notFound("One of those files");
  for (const i of unique) {
    if (input.folderId) db().placements.set(slot(p.id, i.kind, i.id), input.folderId);
    else db().placements.delete(slot(p.id, i.kind, i.id));
  }
  return { moved: unique.length };
}
