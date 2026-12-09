"use client";

import { useCallback, useEffect, useState, type DragEvent } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CircleAlert, ScrollText, Upload } from "lucide-react";
import type { Project, ProjectNote } from "@big-brain/types";
import { Alert, Button, cx, EmptyState, Modal, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { NoteEditor } from "./note-editor";
import { NoteHistory } from "./note-history";
import { NoteList } from "./note-list";
import { NoteReader } from "./note-reader";
import { draftFromClipboard, draftFromFile, type NoteDraft } from "./paste-draft";

type Editing = { kind: "edit"; note: ProjectNote } | { kind: "new"; draft?: NoteDraft } | null;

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
  const [dirty, setDirty] = useState(false);
  const [pendingNav, setPendingNav] = useState<(() => void) | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [history, setHistory] = useState<ProjectNote | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const select = useCallback(
    (id: string | null) => {
      const next = new URLSearchParams(params.toString());
      if (id) next.set("note", id);
      else next.delete("note");
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );

  /** Runs `go` now, or after the person agrees to drop unsaved edits. */
  const guarded = useCallback(
    (go: () => void) => {
      if (editing && dirty) setPendingNav(() => go);
      else go();
    },
    [editing, dirty],
  );

  const openDraft = useCallback(
    (draft: NoteDraft) => {
      guarded(() => {
        setEditing({ kind: "new", draft });
        select(null);
      });
    },
    [guarded, select],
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
    if (!canCreate) return;
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) void importFile(file);
  };
  const onDragOver = (e: DragEvent) => {
    if (!canCreate || !e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setDragging(true);
  };

  function afterSave(note: ProjectNote) {
    setEditing(null);
    setDirty(false);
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

  const showDetail = Boolean(editing || selectedId);
  const unknownNote = selectedId && notes.status === "ready" && !notes.data.some((n) => n.id === selectedId) ? selectedId : null;

  return (
    <div
      className={cx("relative flex flex-col gap-4 rounded-card", dragging && "outline-2 outline-dashed outline-accent")}
      onDragOver={onDragOver}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      {fileError ? (
        <Alert tone="danger" urgent icon={CircleAlert} title={fileError} dismissLabel="Dismiss" onDismiss={() => setFileError(null)} />
      ) : null}
      {dragging ? <p className="type-ui m-0 flex items-center gap-2 text-accent-text"><Upload className="bb-ico" aria-hidden />Drop a .md or .txt file to start a note.</p> : null}

      <div className="grid gap-6 lg:grid-cols-[17.5rem_1fr]">
        <NoteList
          className={showDetail ? "hidden lg:flex" : undefined}
          notes={notes}
          selectedId={selectedId}
          canCreate={canCreate}
          onSelect={(id) => guarded(() => { setEditing(null); select(id); })}
          onNew={() => guarded(() => { setEditing({ kind: "new" }); select(null); })}
          onImport={(f) => void importFile(f)}
        />

        <section aria-label="Note" className={cx("min-w-0", !showDetail && "hidden lg:block", (editing || (selectedId && !unknownNote)) && "rounded-card border border-separator bg-surface p-5 shadow-card sm:p-8")}>
          {editing ? (
            <>
              <Button variant="ghost" size="sm" className="mb-2 lg:hidden" onClick={() => guarded(() => setEditing(null))}>
                Back to notes
              </Button>
              <NoteEditor
                key={editing.kind === "edit" ? editing.note.id : "new"}
                projectId={project.id}
                note={editing.kind === "edit" ? editing.note : null}
                draft={editing.kind === "new" ? editing.draft : undefined}
                onSaved={afterSave}
                onCancel={() => setEditing(null)}
                onDirtyChange={setDirty}
              />
            </>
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
            />
          ) : (
            <EmptyState icon={ScrollText} title={unknownNote ? "This note is not available" : "Choose a note"} headingLevel={2} panel>
              {unknownNote ? "It may have been deleted. Pick another one from the list." : canCreate ? "Pick a note from the list, or paste Markdown here to start a new one." : "Pick a note from the list to read it."}
            </EmptyState>
          )}
        </section>
      </div>

      {history ? (
        <NoteHistory
          projectId={project.id}
          note={history}
          onClose={() => setHistory(null)}
          onRestored={(n) => {
            setHistory(null);
            afterSave(n);
          }}
        />
      ) : null}

      <Modal
        open={pendingNav !== null}
        role="alertdialog"
        title="Discard your changes?"
        onClose={() => setPendingNav(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPendingNav(null)}>Keep editing</Button>
            <Button
              variant="danger"
              onClick={() => {
                const go = pendingNav;
                setPendingNav(null);
                setEditing(null);
                setDirty(false);
                go?.();
              }}
            >
              Discard changes
            </Button>
          </>
        }
      >
        What you wrote in this note has not been saved.
      </Modal>
    </div>
  );
}
