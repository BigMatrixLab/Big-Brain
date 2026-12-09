/** Text kept in the browser until the server confirms a save, so a crash or a dropped connection loses nothing. */
export interface KeptDraft {
  title: string;
  body: string;
  /** The note version the text was based on (0 for a note that does not exist yet). */
  baseVersion: number;
}

/** The part of Storage used here, so tests can pass a fake. */
export interface KeepStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const draftKey = (projectId: string, noteId: string | null) => `bb:note-draft:${projectId}:${noteId ?? "new"}`;

function defaultStorage(): KeepStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // blocked storage (private mode, policy)
  }
}

export function readDraft(projectId: string, noteId: string | null, storage: KeepStorage | null = defaultStorage()): KeptDraft | null {
  try {
    const raw = storage?.getItem(draftKey(projectId, noteId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<KeptDraft>;
    if (typeof v.title !== "string" || typeof v.body !== "string") return null;
    return { title: v.title, body: v.body, baseVersion: typeof v.baseVersion === "number" ? v.baseVersion : 0 };
  } catch {
    return null;
  }
}

export function writeDraft(projectId: string, noteId: string | null, draft: KeptDraft, storage: KeepStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(draftKey(projectId, noteId), JSON.stringify(draft));
  } catch {
    // Storage full or blocked: autosave still works, only the local safety copy is lost.
  }
}

export function clearDraft(projectId: string, noteId: string | null, storage: KeepStorage | null = defaultStorage()): void {
  try {
    storage?.removeItem(draftKey(projectId, noteId));
  } catch {
    // Nothing to do.
  }
}

/** Offer the kept text only when it holds something the server does not have. `server` is null for a new note. */
export function shouldOfferRestore(kept: KeptDraft | null, server: { title: string; body: string } | null): boolean {
  if (!kept) return false;
  if (!kept.title.trim() && !kept.body.trim()) return false;
  if (!server) return true;
  return kept.body !== server.body || kept.title !== server.title;
}
