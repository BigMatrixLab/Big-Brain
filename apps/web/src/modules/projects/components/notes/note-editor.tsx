import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type MutableRefObject } from "react";
import { ArrowLeft } from "lucide-react";
import type { PersonRef, ProjectNote } from "@big-brain/types";
import { Button, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useViewer } from "@/shared/session/viewer";
import { LazyRichEditor } from "@/shared/rich-editor/rich-editor.lazy";
import type { RichEditorApi } from "@/shared/rich-editor/rich-editor";
import { AutosaveStatus, ConflictAlert, RestoreAlert } from "./autosave-status";
import { readDraft, shouldOfferRestore, type KeptDraft } from "./draft-keep";
import { LockControl } from "./note-lock";
import { ShareMenu } from "./note-meta";
import { NOTE_TITLE_MAX, type NoteDraft } from "./paste-draft";
import { useAutosave } from "./use-autosave";

export interface EditorProps {
  projectId: string;
  /** The note being edited, or null for a new one. */
  note: ProjectNote | null;
  /** Starting text for a new note (paste or file). */
  draft?: NoteDraft;
  /** First save of a new note: the id exists now. The editor stays mounted. */
  onCreated: (note: ProjectNote) => void;
  /** "Done" or Esc, after everything is saved. `noteId` is null when nothing was ever typed. */
  onDone: (noteId: string | null) => void;
  /** The tab calls this before leaving (another note, back); false means something is still unsaved. */
  flushRef: MutableRefObject<(() => Promise<boolean>) | null>;
  /** The tab hands over pictures dropped outside the text. */
  imagesRef: MutableRefObject<((files: File[]) => void) | null>;
  /** Phones and tablets: back to the list (the tab saves first). */
  onBack?: () => void;
  /** Members of the project, for choosing who can see a locked note. */
  people?: PersonRef[];
}

export function NoteEditor({ projectId, note, draft, onCreated, onDone, flushRef, imagesRef, onBack, people = [] }: EditorProps) {
  const { toast } = useToast();
  const startTitle = note?.title ?? draft?.title ?? "";
  const startBody = note?.body ?? draft?.body ?? "";
  const [title, setTitle] = useState(startTitle);
  const [others, setOthers] = useState(note?.editableByOthers ?? false);
  const [seed, setSeed] = useState({ md: startBody, key: 0 });
  // Locking: a new note is locked as soon as its first save has made it (the choice waits here until then).
  const { viewer } = useViewer();
  const [lockedTo, setLockedTo] = useState<string[] | null>(note?.locked ? note.visibleTo : null);
  const pendingLock = useRef<string[] | null>(null);
  // A lock does not change the text, so it never moves the version; read the current one so the save is accepted.
  const setLock = async (id: string, visibleTo: string[] | null) => {
    const current = await api.projects.notes.get(projectId, id);
    return api.projects.notes.update(projectId, id, { visibleTo, expectedVersion: current.version });
  };
  const bodyRef = useRef(startBody);
  const editorApi = useRef<RichEditorApi | null>(null);

  const autosave = useAutosave({
    projectId,
    note,
    initial: { title: startTitle, body: startBody, editableByOthers: others },
    onCreated: (created) => {
      const lock = pendingLock.current;
      pendingLock.current = null;
      if (!lock) return onCreated(created);
      setLock(created.id, lock)
        .then(onCreated, () => {
          setLockedTo(null);
          toast({ title: "The note was saved but could not be locked. Lock it again.", tone: "danger" });
          onCreated(created);
        });
    },
  });
  const { status, change, flush: save } = autosave;
  // A picture still uploading is not in the text yet: wait for it before the last save.
  const flush = useCallback(async () => {
    await editorApi.current?.settled();
    return save();
  }, [save]);

  // A pasted or dropped draft is not on the server yet: it saves with the first autosave.
  useEffect(() => {
    if (!note && draft) change({ title: draft.title, body: draft.body });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on open
  }, []);

  useEffect(() => {
    flushRef.current = flush;
    return () => {
      flushRef.current = null;
    };
  }, [flush, flushRef]);

  useEffect(() => {
    imagesRef.current = (files) => editorApi.current?.addImages(files);
    return () => {
      imagesRef.current = null;
    };
  }, [imagesRef]);

  const [kept, setKept] = useState<KeptDraft | null>(() => {
    if (!note && draft) return null;
    const stored = readDraft(projectId, note?.id ?? null);
    return shouldOfferRestore(stored, note ? { title: note.title, body: note.body } : null) ? stored : null;
  });

  function restoreKept() {
    if (!kept) return;
    setTitle(kept.title);
    bodyRef.current = kept.body;
    setSeed((s) => ({ md: kept.body, key: s.key + 1 }));
    change({ title: kept.title, body: kept.body });
    setKept(null);
  }

  async function reloadNote() {
    const id = autosave.noteId();
    if (!id) return;
    try {
      const fresh = await api.projects.notes.get(projectId, id);
      setTitle(fresh.title);
      setOthers(fresh.editableByOthers);
      bodyRef.current = fresh.body;
      setSeed((s) => ({ md: fresh.body, key: s.key + 1 }));
      autosave.reset(fresh);
    } catch {
      toast({ title: "Could not reload the note", tone: "danger" });
    }
  }

  async function copyMine() {
    try {
      await navigator.clipboard.writeText(bodyRef.current);
      toast({ title: "Your text is copied" });
    } catch {
      toast({ title: "Could not copy. Select the text and copy it.", tone: "danger" });
    }
  }

  async function done() {
    if (await flush()) onDone(autosave.noteId());
  }

  function onKeyDown(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void save();
    } else if (e.key === "Escape" && !e.defaultPrevented && !(e.target instanceof HTMLElement && e.target.closest('[role="menu"], [role="dialog"], [role="listbox"]'))) {
      e.preventDefault();
      void done();
    }
  }

  return (
    <div className="bb-notes__page" onKeyDown={onKeyDown} onBlur={() => void save()}>
      {/* Stays at the top while the note scrolls: who can edit, the save status, and Done. */}
      <div className="bb-notes__bar">
        {onBack ? (
          <Button variant="ghost" size="sm" icon={ArrowLeft} className="-ml-1 lg:hidden" onClick={onBack}>
            Back to notes
          </Button>
        ) : null}
        {!note || note.canManage ? (
          <ShareMenu
            editableByOthers={others}
            onChange={(v) => {
              setOthers(v);
              change({ editableByOthers: v });
            }}
          />
        ) : null}
        {!note || note.author.id === viewer.id ? (
          <LockControl
            note={{ locked: lockedTo !== null, visibleTo: lockedTo ?? [], author: { id: viewer.id } as ProjectNote["author"] }}
            people={people}
            onChange={async (visibleTo) => {
              const id = autosave.noteId();
              if (!id) {
                pendingLock.current = visibleTo;
                setLockedTo(visibleTo);
                return;
              }
              await setLock(id, visibleTo);
              setLockedTo(visibleTo);
            }}
          />
        ) : null}
        <AutosaveStatus status={status} onRetry={autosave.retry} />
        <Button variant="secondary" size="sm" className="ml-auto" onClick={() => void done()}>
          Done
        </Button>
      </div>

      <div className="bb-notes__body bb-notes__body--full">
      {status.kind === "conflict" ? <ConflictAlert onReload={reloadNote} onCopy={copyMine} /> : null}
      {status.kind === "error" ? (
        <p role="alert" className="type-ui m-0 text-danger">
          {status.message}
        </p>
      ) : null}
      {kept ? <RestoreAlert onRestore={restoreKept} onDiscard={() => { autosave.discardKept(); setKept(null); }} /> : null}

      <div className="flex flex-col gap-1">
        <label htmlFor="note-title" className="bb-notes__eyebrow">
          Title
        </label>
        <input
          id="note-title"
          type="text"
          value={title}
          maxLength={NOTE_TITLE_MAX}
          placeholder="Untitled note"
          autoFocus={!note && !draft}
          autoComplete="off"
          onChange={(e) => {
            setTitle(e.target.value);
            change({ title: e.target.value });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              editorApi.current?.focus();
            }
          }}
          className="bb-notes__titlefield"
        />
      </div>

      <LazyRichEditor
        className="bb-rich--doc"
        label="Note text"
        placeholder="Write your note. Paste Markdown or text from the web and it keeps its formatting."
        mode="note"
        uploadImage={(file) => api.projects.notes.uploadImage(file)}
        initialMarkdown={seed.md}
        resetKey={seed.key}
        autoFocus={Boolean(draft) && !note}
        onChange={(md) => {
          bodyRef.current = md;
          change({ body: md });
        }}
        onReady={(a) => {
          editorApi.current = a;
        }}
      />
      </div>
    </div>
  );
}
