import { useCallback, useEffect, useRef, useState } from "react";
import type { ProjectNote } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { AutosaveEngine, type NoteSnapshot, type SaveStatus } from "./autosave-engine";
import { clearDraft, writeDraft } from "./draft-keep";

export interface UseAutosaveOptions {
  projectId: string;
  /** The saved note being edited, or null for a new one. */
  note: ProjectNote | null;
  initial: NoteSnapshot;
  /** First save of a new note: the id now exists (update the URL, keep the editor mounted). */
  onCreated?: (note: ProjectNote) => void;
  onSaved?: (note: ProjectNote) => void;
}

export interface Autosave {
  status: SaveStatus;
  /** Report an edit. Pass only what changed. */
  change: (next: Partial<NoteSnapshot>) => void;
  /** Save at once. Resolves true when nothing typed is left unconfirmed. */
  flush: () => Promise<boolean>;
  /** Try again now (Retry button). */
  retry: () => void;
  /** After "Reload note": adopt the fresh note and start saving again. */
  reset: (note: ProjectNote) => void;
  discardKept: () => void;
  /** The saved note's id, once there is one. */
  noteId: () => string | null;
  unconfirmed: () => boolean;
}

/** Wires the autosave engine to the page: flush on blur-away, hidden tab, page hide and unmount; retry when back online. */
export function useAutosave({ projectId, note, initial, onCreated, onSaved }: UseAutosaveOptions): Autosave {
  const [status, setStatus] = useState<SaveStatus>({ kind: "idle" });
  const callbacks = useRef({ onCreated, onSaved });
  callbacks.current = { onCreated, onSaved };
  const engineRef = useRef<AutosaveEngine | null>(null);
  const mounted = useRef(true);

  if (!engineRef.current) {
    engineRef.current = new AutosaveEngine({
      note,
      initial,
      onStatus: setStatus,
      onCreated: (n) => mounted.current && callbacks.current.onCreated?.(n),
      onSaved: (n) => mounted.current && callbacks.current.onSaved?.(n),
      keep: {
        write: (id, draft) => writeDraft(projectId, id, draft),
        clear: (id) => clearDraft(projectId, id),
      },
      saver: {
        create: (input) => api.projects.notes.create(projectId, input),
        update: (id, input) => api.projects.notes.update(projectId, id, input),
      },
    });
  }
  const engine = engineRef.current;

  useEffect(() => {
    mounted.current = true;
    const flush = () => void engine.flush();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const onOnline = () => void engine.retryNow();
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      const k = engine.status.kind;
      if (engine.unconfirmed && (k === "saving" || k === "offline" || k === "error")) e.preventDefault();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    window.addEventListener("online", onOnline);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("beforeunload", onBeforeUnload);
      // Leaving the editor (route change, another note): send what is left, then stop reporting to this component.
      // No dispose: strict mode re-runs this effect, and an offline retry may still finish in the background.
      mounted.current = false;
      void engine.flush();
    };
  }, [engine]);

  return {
    status,
    change: useCallback((next) => engine.change(next), [engine]),
    flush: useCallback(() => engine.flush(), [engine]),
    retry: useCallback(() => void engine.retryNow(), [engine]),
    reset: useCallback((n) => engine.reset(n), [engine]),
    discardKept: useCallback(() => engine.discardKept(), [engine]),
    noteId: useCallback(() => engine.noteId, [engine]),
    unconfirmed: useCallback(() => engine.unconfirmed, [engine]),
  };
}
