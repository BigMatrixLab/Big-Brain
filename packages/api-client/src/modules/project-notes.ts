import type { CreateProjectNoteInput, ProjectNote, ProjectNoteSummary, ProjectNoteVersion, UpdateProjectNoteInput } from "@big-brain/types";
import { uploadFile } from "../files";
import type { Http } from "../http";

export { mockProjectNotes, resetMockProjectNotes } from "./project-notes-mock";

/** The Notes tab of a project. Members read and create; editing follows `canEdit`, deleting `canManage`. */
export interface ProjectNotesApi {
  /** Pinned first, then newest edited. The body is not sent: use `get`. */
  list(projectId: string): Promise<ProjectNoteSummary[]>;
  get(projectId: string, noteId: string): Promise<ProjectNote>;
  create(projectId: string, input: CreateProjectNoteInput): Promise<ProjectNote>;
  /** A stale `expectedVersion` fails with ApiError `conflict` (HTTP 409). */
  update(projectId: string, noteId: string, input: UpdateProjectNoteInput): Promise<ProjectNote>;
  /** Soft delete. Undo it with `restore`. */
  remove(projectId: string, noteId: string): Promise<void>;
  restore(projectId: string, noteId: string): Promise<ProjectNote>;
  /** Every saved version, newest first, for anyone who can read the note. */
  history(projectId: string, noteId: string): Promise<ProjectNoteVersion[]>;
  /** Uploads a picture for a note and returns its file id. Name it in the note's text (`noteImageSrc`) and save: others see it from then on. */
  uploadImage(file: File): Promise<string>;
  /** Saves an older version as a new one (kind "restored"). Needs `canEdit`. */
  restoreVersion(projectId: string, noteId: string, input: { version: number; expectedVersion: number }): Promise<ProjectNote>;
}

const enc = encodeURIComponent;

export function httpProjectNotes(http: Http): ProjectNotesApi {
  const base = (projectId: string) => `/v1/projects/${enc(projectId)}/notes`;
  const one = (projectId: string, noteId: string) => `${base(projectId)}/${enc(noteId)}`;
  const items = <T>(p: Promise<{ items: T[] } | T[]>) => p.then((r) => (Array.isArray(r) ? r : r.items));
  return {
    list: (projectId) => items(http.get(base(projectId))),
    get: (projectId, noteId) => http.get(one(projectId, noteId)),
    create: (projectId, input) => http.post(base(projectId), input),
    update: (projectId, noteId, input) => http.patch(one(projectId, noteId), input),
    remove: async (projectId, noteId) => {
      await http.delete(one(projectId, noteId));
    },
    restore: (projectId, noteId) => http.post(`${one(projectId, noteId)}/restore`),
    history: (projectId, noteId) => items(http.get(`${one(projectId, noteId)}/history`)),
    uploadImage: (file) => uploadFile(http, file, { name: file.name || "image", ownerModule: "note" }),
    restoreVersion: (projectId, noteId, input) => http.post(`${one(projectId, noteId)}/restore-version`, input),
  };
}
