import type { ProjectNote } from "@big-brain/types";
import { titleFromMarkdown } from "@/shared/markdown/markdown-outline";
import { NOTE_BODY_MAX, NOTE_TITLE_MAX } from "./paste-draft";
import type { KeptDraft } from "./draft-keep";

export type SaveStatus =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; at: number }
  | { kind: "offline" }
  | { kind: "conflict" }
  | { kind: "error"; message: string };

export interface NoteSnapshot {
  title: string;
  body: string;
  editableByOthers: boolean;
}

export interface NoteSaver {
  create(input: { title: string; body: string; editableByOthers: boolean }): Promise<ProjectNote>;
  update(
    id: string,
    input: { title: string; body: string; editableByOthers?: boolean; autosave: true; expectedVersion: number },
  ): Promise<ProjectNote>;
}

export interface LocalKeep {
  write(noteId: string | null, draft: KeptDraft): void;
  clear(noteId: string | null): void;
}

export interface EngineOptions {
  saver: NoteSaver;
  keep: LocalKeep;
  /** The saved note this editor opened, or null for a new note. */
  note: ProjectNote | null;
  /** What the editor starts with (the note, a pasted draft, or empty). */
  initial: NoteSnapshot;
  onStatus: (status: SaveStatus) => void;
  onCreated?: (note: ProjectNote) => void;
  onSaved?: (note: ProjectNote) => void;
  now?: () => number;
}

export const DEBOUNCE_MS = 1000;
export const RETRY_DELAYS_MS = [2000, 5000, 15_000, 30_000] as const;
const FALLBACK_TITLE = "Untitled note";

/** Trimmed, 1 to 120 characters: the typed title, else the first heading or line of the text. */
export function resolveTitle(title: string, body: string): string {
  const typed = title.trim();
  const picked = typed || titleFromMarkdown(body).trim();
  return picked.slice(0, NOTE_TITLE_MAX).trim() || FALLBACK_TITLE;
}

const keyOf = (s: NoteSnapshot) => JSON.stringify([s.title, s.body, s.editableByOthers]);
const isEmpty = (s: NoteSnapshot) => !s.title.trim() && !s.body.trim();

/**
 * Autosave without React: debounce, one save in flight, version chaining, retries and the status machine.
 * The hook in use-autosave.ts only wires it to the page (events, state).
 */
export class AutosaveEngine {
  private id: string | null;
  private version: number;
  private latest: NoteSnapshot;
  private savedKey: string;
  private savedOthers: boolean;
  private debounce: ReturnType<typeof setTimeout> | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;
  private retryIndex = 0;
  private running: Promise<boolean> | null = null;
  private stopped = false;
  private disposed = false;
  private current: SaveStatus = { kind: "idle" };

  constructor(private readonly opts: EngineOptions) {
    this.id = opts.note?.id ?? null;
    this.version = opts.note?.version ?? 0;
    this.latest = opts.initial;
    // A brand new note counts as "saved" while empty, so nothing is created until there is text.
    this.savedKey = opts.note ? keyOf({ title: opts.note.title, body: opts.note.body, editableByOthers: opts.note.editableByOthers }) : keyOf({ title: "", body: "", editableByOthers: opts.initial.editableByOthers });
    this.savedOthers = opts.note?.editableByOthers ?? opts.initial.editableByOthers;
  }

  get status(): SaveStatus {
    return this.current;
  }
  get noteId(): string | null {
    return this.id;
  }
  /** True while text exists that the server has not confirmed. */
  get unconfirmed(): boolean {
    return this.isDirty();
  }

  private setStatus(s: SaveStatus) {
    this.current = s;
    if (!this.disposed) this.opts.onStatus(s);
  }

  private isDirty(): boolean {
    if (keyOf(this.latest) === this.savedKey) return false;
    return this.id !== null || !isEmpty(this.latest);
  }

  /** Called on every edit. Keeps the text locally and (re)starts the 1 second debounce. */
  change(next: Partial<NoteSnapshot>): void {
    if (this.disposed) return;
    this.latest = { ...this.latest, ...next };
    if (!this.isDirty()) {
      this.clearTimers();
      if (this.id === null) this.opts.keep.clear(null);
      return;
    }
    this.opts.keep.write(this.id, { title: this.latest.title, body: this.latest.body, baseVersion: this.version });
    if (this.stopped) return; // conflict: the text stays in the editor and in the local keep, nothing is sent
    if (this.current.kind === "saved" || this.current.kind === "idle") this.setStatus({ kind: "idle" });
    if (this.retry) return; // a retry is already scheduled and will send the latest text
    if (this.debounce) clearTimeout(this.debounce);
    this.debounce = setTimeout(() => {
      this.debounce = null;
      void this.flush();
    }, DEBOUNCE_MS);
  }

  /** Saves now. Resolves true when everything typed so far is confirmed (or there was nothing to save). */
  flush(): Promise<boolean> {
    this.clearTimers();
    if (this.stopped) return Promise.resolve(false);
    if (this.running) return this.running;
    this.running = this.drain().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Retry button and the browser's `online` event: try again straight away. */
  retryNow(): Promise<boolean> {
    this.retryIndex = 0;
    return this.flush();
  }

  /** After "Reload note": adopt the fresh note, drop the local text and start autosaving again. */
  reset(note: ProjectNote): void {
    this.clearTimers();
    this.opts.keep.clear(note.id);
    this.id = note.id;
    this.version = note.version;
    this.latest = { title: note.title, body: note.body, editableByOthers: note.editableByOthers };
    this.savedKey = keyOf(this.latest);
    this.savedOthers = note.editableByOthers;
    this.stopped = false;
    this.retryIndex = 0;
    this.setStatus({ kind: "idle" });
  }

  /** Throw away the kept local copy (the "Discard it" choice). */
  discardKept(): void {
    this.opts.keep.clear(this.id);
  }

  dispose(): void {
    this.clearTimers();
    this.disposed = true;
  }

  private clearTimers() {
    if (this.debounce) clearTimeout(this.debounce);
    if (this.retry) clearTimeout(this.retry);
    this.debounce = null;
    this.retry = null;
  }

  private async drain(): Promise<boolean> {
    while (this.isDirty()) {
      if (this.stopped) return false;
      if (this.latest.body.length > NOTE_BODY_MAX) {
        this.setStatus({ kind: "error", message: "This note is over 100,000 characters. Shorten it to save." });
        return false;
      }
      if (!(await this.saveOnce(this.latest))) return false;
    }
    if (this.current.kind === "saving") this.setStatus({ kind: "idle" });
    return true;
  }

  private async saveOnce(snap: NoteSnapshot): Promise<boolean> {
    this.setStatus({ kind: "saving" });
    const title = resolveTitle(snap.title, snap.body);
    const wasNew = this.id === null;
    const keyBefore = this.id;
    try {
      const note = wasNew
        ? await this.opts.saver.create({ title, body: snap.body, editableByOthers: snap.editableByOthers })
        : await this.opts.saver.update(this.id as string, {
            title,
            body: snap.body,
            ...(snap.editableByOthers !== this.savedOthers ? { editableByOthers: snap.editableByOthers } : {}),
            autosave: true,
            expectedVersion: this.version,
          });
      this.id = note.id;
      this.version = note.version;
      this.savedKey = keyOf(snap);
      this.savedOthers = snap.editableByOthers;
      this.retryIndex = 0;
      this.opts.keep.clear(keyBefore);
      if (this.isDirty()) this.opts.keep.write(this.id, { title: this.latest.title, body: this.latest.body, baseVersion: this.version });
      if (!this.disposed) {
        if (wasNew) this.opts.onCreated?.(note);
        this.opts.onSaved?.(note);
      }
      this.setStatus({ kind: "saved", at: (this.opts.now ?? Date.now)() });
      return true;
    } catch (err) {
      return this.failed(err);
    }
  }

  private failed(err: unknown): false {
    const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : "unknown";
    if (code === "conflict") {
      this.stopped = true;
      this.clearTimers();
      this.setStatus({ kind: "conflict" });
    } else if (code === "network_error") {
      this.setStatus({ kind: "offline" });
      const delay = RETRY_DELAYS_MS[Math.min(this.retryIndex, RETRY_DELAYS_MS.length - 1)] as number;
      this.retryIndex += 1;
      if (this.retry) clearTimeout(this.retry);
      this.retry = setTimeout(() => {
        this.retry = null;
        void this.flush();
      }, delay);
    } else {
      const message = err instanceof Error ? err.message : "The note could not be saved.";
      this.setStatus({ kind: "error", message });
    }
    return false;
  }
}
