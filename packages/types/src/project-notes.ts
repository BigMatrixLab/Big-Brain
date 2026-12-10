import type { PersonRef } from "./core";

/** A note in a project's Notes tab, as listed. The body is not sent in the list. */
export interface ProjectNoteSummary {
  id: string;
  title: string;
  /** The first 160 characters of the text, Markdown marks removed. */
  preview: string;
  pinned: boolean;
  author: PersonRef;
  createdAt: string;
  updatedAt: string;
  updatedBy: PersonRef;
  /** The author chose that other members may edit the text. False means view only for everyone but the author. */
  editableByOthers: boolean;
  /** This viewer may change the text: the author, Admins and Superadmins always; other members only when `editableByOthers`. False while the project is archived. */
  canEdit: boolean;
  /** The author locked the note: only the author and the people they chose can see it. Admins and Superadmins cannot either. */
  locked: boolean;
  /** Locked notes: the people chosen. Sent to the author only; others get an empty list. Empty when not locked. */
  visibleTo: string[];
  /** This viewer may delete it and change who can edit: the author, Admins and Superadmins. False while the project is archived. */
  canManage: boolean;
}

/** A whole note: the summary and its Markdown text. */
export interface ProjectNote extends ProjectNoteSummary {
  /** Raw Markdown. The browser renders it; the server never parses it. */
  body: string;
  /** Goes up by one on every edit. Send it back as `expectedVersion` to detect a stale editor. */
  version: number;
}

/** One saved version of a note, kept on every edit. */
export interface ProjectNoteVersion {
  version: number;
  title: string;
  body: string;
  editedBy: PersonRef;
  editedAt: string;
  /** What this save did: the first version, an edit, or restoring an older version. */
  kind: "created" | "edited" | "restored";
}

export interface CreateProjectNoteInput {
  title: string;
  body: string;
  pinned?: boolean;
  editableByOthers?: boolean;
  /** Lock the note to the author and these project members. */
  visibleTo?: string[];
}

export interface UpdateProjectNoteInput {
  title?: string;
  body?: string;
  pinned?: boolean;
  /** Only the author, Admins and Superadmins may change this. */
  editableByOthers?: boolean;
  /** Only the author. A list locks the note to the author and these members; null unlocks it. */
  visibleTo?: string[] | null;
  /**
   * Set by the editor's autosave. The server then merges this save into the latest history entry when the same
   * person made it less than 10 minutes ago, so history shows one entry per editing session, not one per pause.
   */
  autosave?: boolean;
  /** The version the editor opened. A different current version gives a 409 `conflict`. */
  expectedVersion: number;
}
