"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CircleAlert, Copy, FileText, Plus, ScrollText, Upload } from "lucide-react";
import type { Project, ProjectNote } from "@big-brain/types";
import { Alert, Button, cx, EmptyState, IconButton, Panel, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { droppedImages } from "@/shared/files/images";
import { NoteEditor } from "./note-editor";
import { NoteHistory } from "./note-history";
import { NoteList } from "./note-list";
import { NoteReader } from "./note-reader";
import { draftFromClipboard, draftFromFile, type NoteDraft } from "./paste-draft";

type Editing = { kind: "edit"; note: ProjectNote } | { kind: "new"; nonce: number; draft?: NoteDraft } | null;

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
}

/** Notes of one project. URL: `?id=<project>&tab=notes&note=<noteId>`. */
export function NotesTab({ project }: { project: Project }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { toast } = useToast();
  const selectedId = params.get("note");
  const notes = useResource(() => api.projects.notes.list(project.id), [project.id], { keepOnReload: true });
  const canCreate = project.permissions.canEdit && project.status !== "archived";

  const [editing, setEditing] = useState<Editing>(null);
  const flushRef = useRef<(() => Promise<boolean>) | null>(null);
  const imagesRef = useRef<((files: File[]) => void) | null>(null);
  const newCount = useRef(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [history, setHistory] = useState<ProjectNote | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const select = useCallback(
    (id: string | null) => {
      const next = new URLSearchParams(params.toString());
      if (id) next.set("note", id);
      else next.delete("note");
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );

  /** Saves what is typed, then runs `go`. If the save fails the editor stays open and shows why. */
  const guarded = useCallback(async (go: () => void) => {
    const saved = (await flushRef.current?.()) ?? true;
    if (saved) go();
  }, []);

  const startNew = useCallback((draft?: NoteDraft) => {
    newCount.current += 1;
    setEditing({ kind: "new", nonce: newCount.current, draft });
  }, []);

  const openDraft = useCallback(
    (draft: NoteDraft) => {
      void guarded(() => {
        startNew(draft);
        select(null);
      });
    },
    [guarded, select, startNew],
  );

  const importFile = useCallback(
    async (file: File) => {
      setFileError(null);
      const result = await draftFromFile(file, () => file.text());
      if (result.ok) openDraft(result.draft);
      else setFileError(result.error);
    },
    [openDraft],
  );

  // Paste anywhere on the tab, except inside a field, starts a draft.
  useEffect(() => {
    if (!canCreate) return;
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target) || !e.clipboardData || document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      const draft = draftFromClipboard({ text: e.clipboardData.getData("text/plain"), html: e.clipboardData.getData("text/html") || undefined });
      if (!draft) return;
      e.preventDefault();
      openDraft(draft);
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [canCreate, openDraft]);

  const onDrop = (e: DragEvent) => {
    setDragging(false);
    // The editor took it: pictures dropped on the text go where they were dropped.
    if (!canCreate || e.defaultPrevented) return;
    e.preventDefault();
    const images = droppedImages(e.dataTransfer);
    if (images.length) {
      if (imagesRef.current) imagesRef.current(images);
      else setFileError("Open a note to edit it, or start a new one, then drop the image.");
      return;
    }
    const file = e.dataTransfer.files[0];
    if (file) void importFile(file);
  };
  const onDragOver = (e: DragEvent) => {
    if (!canCreate || !e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setDragging(true);
  };

  /** The first autosave of a new note: show its id in the URL and the list, keep the editor as it is. */
  function afterCreated(note: ProjectNote) {
    notes.reload();
    select(note.id);
  }

  /** Done: the reader shows the latest saved note. */
  function afterDone(noteId: string | null) {
    setEditing(null);
    setRefreshKey((n) => n + 1);
    notes.reload();
    select(noteId);
  }

  function afterRestore(note: ProjectNote) {
    setEditing(null);
    setRefreshKey((n) => n + 1);
    notes.reload();
    select(note.id);
  }

  async function afterDelete(note: ProjectNote) {
    select(null);
    notes.reload();
    toast({
      title: "Note deleted",
      onUndo: () => {
        api.projects.notes
          .restore(project.id, note.id)
          .then((restored) => {
            notes.reload();
            select(restored.id);
          })
          .catch(() => toast({ title: "Could not restore the note", tone: "danger" }));
      },
    });
  }

  const pickFile = () => fileInput.current?.click();
  const newNote = () => void guarded(() => { startNew(); select(null); });
  // The empty list offers New note and Import itself; otherwise they sit in the header, also while loading or after an error.
  const headerActions = canCreate && !(notes.status === "ready" && notes.data.length === 0);
  const dropHint = editing ? "Drop an image to add it to this note, or a .md or .txt file to start another." : "Drop a .md or .txt file to start a note.";
  const showDetail = Boolean(editing || selectedId);
  const unknownNote = selectedId && notes.status === "ready" && !notes.data.some((n) => n.id === selectedId) ? selectedId : null;

  return (
    <div className="flex flex-col gap-4" onDragOver={onDragOver} onDragLeave={() => setDragging(false)} onDrop={onDrop}>
      {fileError ? (
        <Alert tone="danger" urgent icon={CircleAlert} title={fileError} dismissLabel="Dismiss" onDismiss={() => setFileError(null)} />
      ) : null}

      {/* One card: the list on the left, a divider, the note on the right (one at a time on smaller screens). */}
      <Panel
        title="Notes"
        headingLevel={2}
        meta={notes.status === "ready" ? notes.data.length : undefined}
        actions={
          headerActions ? (
            <>
              <IconButton variant="ghost" size="sm" icon={Upload} label="Import .md file" onClick={pickFile} />
              <Button size="sm" icon={Plus} onClick={newNote}>
                New note
              </Button>
            </>
          ) : undefined
        }
        className={cx("bb-notes", showDetail && "has-detail")}
        bodyClassName="bb-notes__grid"
      >
        {dragging ? (
          <div className="bb-notes__drop" aria-hidden>
            <span className="bb-notes__dropicon">
              <Upload className="bb-ico" />
            </span>
            <p className="type-ui m-0 px-4 text-center">{dropHint}</p>
          </div>
        ) : null}
        {dragging ? <p className="sr-only" role="status">{dropHint}</p> : null}

        <NoteList
          className={showDetail ? "hidden lg:flex" : undefined}
          notes={notes}
          selectedId={selectedId}
          canCreate={canCreate}
          onSelect={(id) => void guarded(() => { setEditing(null); select(id); })}
          onNew={newNote}
          onPickFile={pickFile}
        />

        <section aria-label="Note" className={cx("bb-notes__doc", !showDetail && "hidden lg:flex")}>
          {editing ? (
            <NoteEditor
              key={editing.kind === "edit" ? editing.note.id : `new-${editing.nonce}`}
              projectId={project.id}
              note={editing.kind === "edit" ? editing.note : null}
              draft={editing.kind === "new" ? editing.draft : undefined}
              onCreated={afterCreated}
              onDone={afterDone}
              onBack={() => void guarded(() => { setEditing(null); notes.reload(); })}
              flushRef={flushRef}
              imagesRef={imagesRef}
              people={project.members.map((m) => m.person)}
            />
          ) : selectedId && !unknownNote ? (
            <NoteReader
              key={selectedId}
              projectId={project.id}
              noteId={selectedId}
              refreshKey={refreshKey}
              onBack={() => select(null)}
              onEdit={(note) => setEditing({ kind: "edit", note })}
              onHistory={setHistory}
              onChanged={notes.reload}
              onDeleted={afterDelete}
              people={project.members.map((m) => m.person)}
            />
          ) : (
            <div className="bb-notes__blank">
              <EmptyState icon={ScrollText} title={unknownNote ? "This note is not available" : "Choose a note"} headingLevel={2}>
                {unknownNote ? "It may have been deleted. Pick another one from the list." : canCreate ? "Pick a note from the list, or start one of these ways." : "Pick a note from the list to read it."}
              </EmptyState>
              {canCreate && !unknownNote ? (
                <ul className="bb-notes__ways" aria-label="Ways to start a note">
                  <li>
                    <Plus className="bb-ico" aria-hidden />
                    <span>
                      <b>New note</b> in the list
                    </span>
                  </li>
                  <li>
                    <Copy className="bb-ico" aria-hidden />
                    <span>
                      <b>Paste</b> Markdown anywhere on this tab
                    </span>
                  </li>
                  <li>
                    <FileText className="bb-ico" aria-hidden />
                    <span>
                      <b>Drop</b> a .md or .txt file here
                    </span>
                  </li>
                </ul>
              ) : null}
            </div>
          )}
        </section>
      </Panel>

      {canCreate ? (
        <input
          ref={fileInput}
          type="file"
          hidden
          accept=".md,.markdown,.txt,text/markdown,text/plain"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void importFile(file);
          }}
        />
      ) : null}

      {history ? (
        <NoteHistory
          projectId={project.id}
          note={history}
          onClose={() => setHistory(null)}
          onRestored={(n) => {
            setHistory(null);
            afterRestore(n);
          }}
        />
      ) : null}
    </div>
  );
}
