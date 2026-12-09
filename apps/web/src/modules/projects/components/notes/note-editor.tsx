import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { Copy, Save, TriangleAlert } from "lucide-react";
import type { ProjectNote } from "@big-brain/types";
import { Alert, Button, SegmentedControl, TextArea, TextField, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { pasteToMarkdown } from "@/shared/markdown/html-to-markdown";
import { LazyMarkdownView } from "@/shared/markdown/markdown-view.lazy";
import { insertAt, NOTE_BODY_MAX, NOTE_TITLE_MAX, type NoteDraft } from "./paste-draft";
import { ShareMenu } from "./note-meta";

export interface EditorProps {
  projectId: string;
  /** The note being edited, or null for a new one. */
  note: ProjectNote | null;
  /** Starting text for a new note (paste or file). */
  draft?: NoteDraft;
  onSaved: (note: ProjectNote) => void;
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
}

const isHtmlPaste = (e: ClipboardEvent) => e.clipboardData.types.includes("text/html");

export function NoteEditor({ projectId, note, draft, onSaved, onCancel, onDirtyChange }: EditorProps) {
  const { toast } = useToast();
  const [base, setBase] = useState(note);
  const startTitle = base?.title ?? draft?.title ?? "";
  const startBody = base?.body ?? draft?.body ?? "";
  const [title, setTitle] = useState(startTitle);
  const [body, setBody] = useState(startBody);
  const [others, setOthers] = useState(base?.editableByOthers ?? false);
  const [pane, setPane] = useState<"write" | "preview">("write");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [titleError, setTitleError] = useState<string | undefined>();
  const [conflict, setConflict] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // A pasted or dropped draft counts as unsaved from the start: nothing is stored until Save.
  const dirty = (!base && Boolean(draft)) || title !== startTitle || body !== startBody || others !== (base?.editableByOthers ?? false);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const [save, { busy, error, reset }] = useAction(async () => {
    const input = { title: title.trim(), body, editableByOthers: others };
    return base ? api.projects.notes.update(projectId, base.id, { ...input, expectedVersion: base.version }) : api.projects.notes.create(projectId, input);
  });

  const validateTitle = (v: string) => (v.trim() ? undefined : "Enter a title for this note.");
  const tooLong = body.length > NOTE_BODY_MAX;

  async function submit() {
    const problem = validateTitle(title);
    setTitleError(problem);
    if (problem || tooLong) return;
    setConflict(false);
    const saved = await save();
    if (saved) {
      onDirtyChange(false);
      toast({ title: "Note saved" });
      onSaved(saved);
    }
  }
  useEffect(() => {
    if (error?.code === "conflict") setConflict(true);
  }, [error]);

  async function reloadNote() {
    if (!base) return;
    try {
      const fresh = await api.projects.notes.get(projectId, base.id);
      setBase(fresh);
      setTitle(fresh.title);
      setBody(fresh.body);
      setOthers(fresh.editableByOthers);
      setConflict(false);
      reset();
    } catch {
      toast({ title: "Could not reload the note", tone: "danger" });
    }
  }

  async function copyMine() {
    try {
      await navigator.clipboard.writeText(body);
      toast({ title: "Your text is copied" });
    } catch {
      toast({ title: "Could not copy. Select the text and copy it.", tone: "danger" });
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      void submit();
    }
  }

  function onBodyPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    if (!isHtmlPaste(e)) return; // plain text pastes normally
    const md = pasteToMarkdown({ text: e.clipboardData.getData("text/plain"), html: e.clipboardData.getData("text/html") });
    if (!md) return;
    e.preventDefault();
    const el = e.currentTarget;
    const next = insertAt(body, el.selectionStart, el.selectionEnd, md);
    setBody(next.value);
    requestAnimationFrame(() => bodyRef.current?.setSelectionRange(next.caret, next.caret));
  }

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onKeyDown={onKeyDown}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
      noValidate
    >
      {conflict ? (
        <Alert tone="danger" urgent icon={TriangleAlert} title="This note changed since you opened it." actions={
          <span className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={reloadNote}>Reload note</Button>
            <Button size="sm" variant="secondary" icon={Copy} onClick={copyMine}>Copy my text</Button>
          </span>
        }>
          Reload to see the latest text (this drops your edits), or copy your text first.
        </Alert>
      ) : error ? (
        <Alert tone="danger" urgent title="Could not save the note">{error.message}</Alert>
      ) : null}

      <TextField
        label="Title"
        value={title}
        onValueChange={(v) => {
          setTitle(v);
          if (titleError) setTitleError(validateTitle(v));
        }}
        validate={validateTitle}
        error={titleError}
        maxLength={NOTE_TITLE_MAX}
        showCount
        autoFocus={!draft}
        required
      />

      <div className="lg:hidden">
        <SegmentedControl label="Editor view" options={[{ value: "write", label: "Write" }, { value: "preview", label: "Preview" }]} value={pane} onValueChange={setPane} block />
      </div>

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <div className={pane === "write" ? "block min-w-0" : "hidden min-w-0 lg:block"}>
          <TextArea
            ref={bodyRef}
            label="Markdown"
            value={body}
            onValueChange={setBody}
            onPaste={onBodyPaste}
            limit={NOTE_BODY_MAX}
            maxRows={28}
            inputClassName="font-mono min-h-[40vh]"
            spellCheck={false}
          />
        </div>
        <div className={pane === "preview" ? "block min-w-0" : "hidden min-w-0 lg:block"}>
          <p className="type-label mb-1.5 text-text-muted">Preview</p>
          <div className="min-h-[8rem] rounded-card border border-separator bg-surface-raised p-5">
            {body.trim() ? <LazyMarkdownView source={body} /> : <p className="type-meta m-0 text-text-muted">Nothing to preview yet.</p>}
          </div>
        </div>
      </div>

      {confirmDiscard ? (
        <Alert tone="attention" title="Discard your changes?" actions={
          <span className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setConfirmDiscard(false)}>Keep editing</Button>
            <Button size="sm" variant="danger" onClick={() => { onDirtyChange(false); onCancel(); }}>Discard changes</Button>
          </span>
        }>
          What you wrote here has not been saved.
        </Alert>
      ) : null}

      <div className="sticky bottom-0 z-10 -mx-5 flex flex-wrap items-center gap-2 border-t border-separator bg-surface px-5 py-3 sm:-mx-8 sm:px-8">
        <Button type="submit" variant="solid" icon={Save} busy={busy} busyLabel="Saving..." disabled={tooLong}>
          Save note
        </Button>
        <Button variant="secondary" onClick={() => (dirty ? setConfirmDiscard(true) : onCancel())}>
          Cancel
        </Button>
        <span className="type-meta hidden text-text-muted sm:inline">Ctrl or Cmd + Enter saves.</span>
        {!base || base.canManage ? (
          <span className="ml-auto">
            <ShareMenu editableByOthers={others} onChange={setOthers} />
          </span>
        ) : null}
      </div>
    </form>
  );
}
