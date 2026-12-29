import type { CreateProjectNoteInput, ProjectNote, ProjectNoteSummary, ProjectNoteVersion, UpdateProjectNoteInput } from "@big-brain/types";
import { createProjectNoteBody, restoreNoteVersionBody, updateProjectNoteBody } from "@big-brain/validation";
import { ApiError } from "../errors";
import { rememberBlob } from "../mock/blobs";
import { hoursFromNow, people, personRef } from "../mock/fixtures";
import { conflict, hasLevel, invalid, mockList, mockRead, mockWrite, newId, notFound, nowIso, viewer } from "../mock/transport";
import type { ProjectNotesApi } from "./project-notes";
import { LONG_NOTE_BODY, LONG_NOTE_TITLE, SHORT_NOTE_BODY, SHORT_NOTE_TITLE } from "./project-notes-seed";
import { notePreview } from "./project-notes-text";
import { permissionsFor, projectRow, requireEdit, requireSee } from "./projects-mock-views";

/*
 * In-memory notes per project, with the server's rules: members read and create, the author, Admins and
 * Superadmins edit and delete, an archived project blocks writes, a stale expectedVersion is a conflict.
 */

/** Same value as NOTE_MERGE_WINDOW_MS in the API (apps/api cannot be imported from here). */
const NOTE_MERGE_WINDOW_MS = 10 * 60 * 1000;
const STALE ="This note changed since you opened it. Reload to see it.";

interface VersionRow {
  version: number;
  title: string;
  body: string;
  editedById: string;
  editedAt: string;
  kind: ProjectNoteVersion["kind"];
}

interface NoteRow {
  id: string;
  projectId: string;
  title: string;
  body: string;
  pinned: boolean;
  editableByOthers: boolean;
  /** Locked: only the author and these people may see it. */
  visibleTo: string[] | null;
  version: number;
  createdById: string;
  createdAt: string;
  updatedById: string;
  updatedAt: string;
  deletedAt: string | null;
  history: VersionRow[];
}

let notes: NoteRow[] | null = null;
const seeded = new Set<string>();

/** Puts the mock back to its seed data. For tests. */
export function resetMockProjectNotes(): void {
  notes = null;
  seeded.clear();
}

function rows(): NoteRow[] {
  notes ??= [];
  return notes;
}

function makeRow(projectId: string, title: string, body: string, pinned: boolean, editableByOthers: boolean, authorId: string, at: string, id = newId("note")): NoteRow {
  return {
    id,
    projectId,
    title,
    body,
    pinned,
    editableByOthers,
    visibleTo: null,
    version: 1,
    createdById: authorId,
    createdAt: at,
    updatedById: authorId,
    updatedAt: at,
    deletedAt: null,
    history: [{ version: 1, title, body, editedById: authorId, editedAt: at, kind: "created" }],
  };
}

/** Two demo notes the first time a project's notes are opened. */
function seedProject(projectId: string): void {
  if (seeded.has(projectId)) return;
  seeded.add(projectId);
  const members = projectRow(projectId).members.map((m) => m.personId);
  // The long plan is view only and written by an Admin when the project has one; the short note is open to edits.
  const isAdmin = (id: string) => people.find((x) => x.id === id)?.level !== "member";
  const planAuthor = members.find(isAdmin) ?? members[0];
  if (!planAuthor) return;
  const loginAuthor = members.find((id) => id !== planAuthor) ?? planAuthor;
  rows().push(
    makeRow(projectId, LONG_NOTE_TITLE, LONG_NOTE_BODY, true, false, planAuthor, hoursFromNow(-30), `note_${projectId}_plan`),
    makeRow(projectId, SHORT_NOTE_TITLE, SHORT_NOTE_BODY, false, true, loginAuthor, hoursFromNow(-5), `note_${projectId}_login`),
  );
}

/** The author, Admins and Superadmins: delete and change sharing. */
function canManageNote(n: NoteRow): boolean {
  return n.createdById === viewer().id || hasLevel("admin");
}

/** Managers always; other members only when the author allowed it. */
function canEditNote(n: NoteRow): boolean {
  return canManageNote(n) || n.editableByOthers;
}

/** Opens the project for reading (members, Admins, Superadmins) and returns its live notes. */
function open(projectId: string): NoteRow[] {
  const p = projectRow(projectId);
  requireSee(p);
  seedProject(p.id);
  const me = viewer().id;
  return rows().filter((n) => n.projectId === p.id && (!n.visibleTo || n.createdById === me || n.visibleTo.includes(me)));
}

function findNote(projectId: string, noteId: string, includeDeleted = false): NoteRow {
  const found = open(projectId).find((n) => n.id === noteId && (includeDeleted || !n.deletedAt));
  return found ?? notFound("That note");
}

function requireManage(n: NoteRow): void {
  if (!canManageNote(n)) throw new ApiError("forbidden", "Only the author, Admins and Superadmins can do this to the note.", 403);
}

function requireEditNote(n: NoteRow): void {
  if (!canEditNote(n)) throw new ApiError("forbidden", "The author has made this note view only.", 403);
}

function summaryOf(n: NoteRow): ProjectNoteSummary {
  const active = permissionsFor(projectRow(n.projectId)).canEdit;
  return {
    id: n.id,
    title: n.title,
    preview: notePreview(n.body),
    pinned: n.pinned,
    author: personRef(n.createdById),
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
    updatedBy: personRef(n.updatedById),
    editableByOthers: n.editableByOthers,
    locked: n.visibleTo !== null,
    visibleTo: n.visibleTo && n.createdById === viewer().id ? n.visibleTo : [],
    canEdit: active && canEditNote(n),
    canManage: active && canManageNote(n),
  };
}

function noteOf(n: NoteRow): ProjectNote {
  return { ...summaryOf(n), body: n.body, version: n.version };
}

function check<T>(result: { success: true; data: T } | { success: false; error: { issues: { message: string; path: PropertyKey[] }[] } }): T {
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = String(issue?.path[0] ?? "body");
  return invalid(issue?.message ?? "Check the note and try again.", { field });
}

/** Writes a new version of the note and its history row. */
function save(n: NoteRow, change: { title: string; body: string }, kind: "edited" | "restored", autosave = false): void {
  const at = nowIso();
  n.title = change.title;
  n.body = change.body;
  n.version += 1;
  n.updatedById = viewer().id;
  n.updatedAt = at;
  // An autosave folds into the same person's newest history row when it is under 10 minutes old (its kind stays).
  const newest = n.history.reduce<VersionRow | undefined>((a, v) => (!a || v.version > a.version ? v : a), undefined);
  if (autosave && newest && newest.editedById === viewer().id && Date.parse(at) - Date.parse(newest.editedAt) < NOTE_MERGE_WINDOW_MS) {
    Object.assign(newest, { version: n.version, title: n.title, body: n.body, editedAt: at });
    return;
  }
  n.history.push({ version: n.version, title: n.title, body: n.body, editedById: viewer().id, editedAt: at, kind });
}

function expectVersion(n: NoteRow, expected: number): void {
  if (n.version !== expected) conflict(STALE);
}

export function mockProjectNotes(): ProjectNotesApi {
  return {
    list: (projectId) =>
      mockList(
        () =>
          open(projectId)
            .filter((n) => !n.deletedAt)
            .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id))
            .map(summaryOf),
        () => [],
      ),
    get: (projectId, noteId) => mockRead(() => noteOf(findNote(projectId, noteId))),
    create: (projectId, input: CreateProjectNoteInput) =>
      mockWrite(() => {
        const p = projectRow(projectId);
        requireEdit(p);
        seedProject(p.id);
        const data = check(createProjectNoteBody.safeParse(input));
        const row = makeRow(p.id, data.title, data.body, data.pinned ?? false, data.editableByOthers ?? false, viewer().id, nowIso());
        if (data.visibleTo) row.visibleTo = [...new Set(data.visibleTo.filter((id) => id !== viewer().id))];
        rows().push(row);
        return noteOf(row);
      }),
    update: (projectId, noteId, input: UpdateProjectNoteInput) =>
      mockWrite(() => {
        const n = findNote(projectId, noteId);
        requireEdit(projectRow(projectId));
        requireEditNote(n);
        const data = check(updateProjectNoteBody.safeParse(input));
        if (data.editableByOthers !== undefined) requireManage(n);
        if (data.visibleTo !== undefined && n.createdById !== viewer().id) throw new ApiError("forbidden", "Only the author can choose who sees this note.", 403);
        expectVersion(n, data.expectedVersion);
        // Pinning and sharing change the note itself, not its text: no new version, no history row.
        if (data.pinned !== undefined) n.pinned = data.pinned;
        if (data.editableByOthers !== undefined) n.editableByOthers = data.editableByOthers;
        if (data.visibleTo !== undefined) n.visibleTo = data.visibleTo === null ? null : [...new Set(data.visibleTo.filter((id) => id !== viewer().id))];
        const title = data.title ?? n.title;
        const body = data.body ?? n.body;
        if (title !== n.title || body !== n.body) save(n, { title, body }, "edited", data.autosave === true);
        return noteOf(n);
      }),
    remove: (projectId, noteId) =>
      mockWrite(() => {
        const n = findNote(projectId, noteId);
        requireEdit(projectRow(projectId));
        requireManage(n);
        n.deletedAt = nowIso();
      }),
    restore: (projectId, noteId) =>
      mockWrite(() => {
        const n = findNote(projectId, noteId, true);
        requireEdit(projectRow(projectId));
        requireManage(n);
        n.deletedAt = null;
        return noteOf(n);
      }),
    history: (projectId, noteId) =>
      mockRead(() => {
        const n = findNote(projectId, noteId);
        return n.history
          .map((v): ProjectNoteVersion => ({ version: v.version, title: v.title, body: v.body, editedBy: personRef(v.editedById), editedAt: v.editedAt, kind: v.kind }))
          .sort((a, b) => b.version - a.version);
      }),
    uploadImage: (file) => mockWrite(() => rememberBlob(file)),
    restoreVersion: (projectId, noteId, input) =>
      mockWrite(() => {
        const n = findNote(projectId, noteId);
        requireEdit(projectRow(projectId));
        requireEditNote(n);
        const data = check(restoreNoteVersionBody.safeParse(input));
        expectVersion(n, data.expectedVersion);
        const old = n.history.find((v) => v.version === data.version) ?? notFound("That version");
        save(n, { title: old.title, body: old.body }, "restored");
        return noteOf(n);
      }),
  };
}
