import { useMemo, useRef, useState } from "react";
import { CircleAlert, Upload, Lock, ScrollText, Pin, Plus, RotateCcw, SearchX } from "lucide-react";
import { formatRelative } from "@big-brain/shared";
import type { ProjectNoteSummary } from "@big-brain/types";
import { Button, cx, EmptyState, IconButton, LoadingRegion, SearchField, Skeleton } from "@big-brain/ui";
import type { ResourceResult } from "@/shared/data/use-resource";
import { filterNotes, groupNotes } from "./note-filter";
import { previewWithoutTitle } from "./note-text";

export interface ListProps {
  notes: ResourceResult<ProjectNoteSummary[]>;
  selectedId: string | null;
  canCreate: boolean;
  onSelect: (id: string) => void;
  onNew: () => void;
  onImport: (file: File) => void;
  className?: string;
}

function Row({ note, selected, onSelect }: { note: ProjectNoteSummary; selected: boolean; onSelect: () => void }) {
  const preview = previewWithoutTitle(note.preview, note.title);
  return (
    <li>
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        onClick={onSelect}
        className={cx(
          "flex min-h-11 w-full flex-col gap-1 rounded-control px-3 py-2.5 text-left hover:bg-hover",
          "aria-[current=true]:bg-accent-soft aria-[current=true]:hover:bg-accent-soft",
        )}
      >
        <span className="type-ui flex items-center gap-1.5 font-semibold">
          <span className="truncate">{note.title}</span>
          {!note.editableByOthers && !note.canEdit ? <Lock className="bb-ico shrink-0 text-text-muted" aria-label="View only" /> : null}
        </span>
        {preview ? <span className="type-meta line-clamp-2 text-text-muted">{preview}</span> : null}
        <span className="type-meta flex items-center gap-1.5 text-text-muted">
          <span className="truncate">{note.author.name}</span>
          <span aria-hidden>·</span>
          <time dateTime={note.updatedAt} className="shrink-0">{formatRelative(note.updatedAt)}</time>
        </span>
      </button>
    </li>
  );
}

export function NoteList({ notes, selectedId, canCreate, onSelect, onNew, onImport, className }: ListProps) {
  const [query, setQuery] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const groups = useMemo(() => groupNotes(notes.status === "ready" ? filterNotes(notes.data, query) : []), [notes, query]);

  const importButton = canCreate ? (
    <>
      <IconButton variant="secondary" icon={Upload} label="Import .md file" onClick={() => fileInput.current?.click()} />
      <input
        ref={fileInput}
        type="file"
        hidden
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) onImport(file);
        }}
      />
    </>
  ) : null;

  let body;
  if (notes.status === "loading") {
    body = (
      <LoadingRegion label="Loading notes" className="flex flex-col gap-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <Skeleton width="70%" />
            <Skeleton />
            <Skeleton width="40%" />
          </div>
        ))}
      </LoadingRegion>
    );
  } else if (notes.status === "error") {
    body = (
      <EmptyState alert icon={CircleAlert} title="Could not load notes" headingLevel={2} action={<Button icon={RotateCcw} onClick={notes.reload}>Retry</Button>}>
        {notes.error.message}
      </EmptyState>
    );
  } else if (notes.data.length === 0) {
    body = (
      <EmptyState
        icon={ScrollText}
        title="No notes yet"
        headingLevel={2}
        action={canCreate ? <Button icon={Plus} onClick={onNew}>New note</Button> : undefined}
        secondaryAction={canCreate ? <Button variant="secondary" icon={Upload} onClick={() => fileInput.current?.click()}>Import .md file</Button> : undefined}
      >
        {canCreate ? "Paste Markdown or write a note for this project. You can also drop a .md file here." : "Notes written for this project appear here."}
      </EmptyState>
    );
  } else if (groups.pinned.length + groups.others.length === 0) {
    body = (
      <EmptyState icon={SearchX} title="No notes match" headingLevel={2}>
        Try a different word.
      </EmptyState>
    );
  } else {
    body = (
      <div className="flex flex-col gap-3">
        {groups.pinned.length ? (
          <section aria-label="Pinned notes">
            <h3 className="type-label m-0 mb-1 flex items-center gap-1.5 px-3 text-text-muted">
              <Pin className="bb-ico" aria-hidden />
              Pinned
            </h3>
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {groups.pinned.map((n) => <Row key={n.id} note={n} selected={n.id === selectedId} onSelect={() => onSelect(n.id)} />)}
            </ul>
          </section>
        ) : null}
        {groups.others.length ? (
          <section aria-label={groups.pinned.length ? "Other notes" : "Notes"}>
            {groups.pinned.length ? <h3 className="type-label m-0 mb-1 px-3 text-text-muted">Notes</h3> : null}
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {groups.others.map((n) => <Row key={n.id} note={n} selected={n.id === selectedId} onSelect={() => onSelect(n.id)} />)}
            </ul>
          </section>
        ) : null}
      </div>
    );
  }

  const hasNotes = notes.status === "ready" && notes.data.length > 0;
  return (
    <aside aria-label="Notes" className={cx("flex min-w-0 flex-col gap-3", className)}>
      {hasNotes || canCreate ? (
        <div className="flex flex-col gap-2">
          {canCreate ? (
            <div className="flex gap-2">
              <Button variant="secondary" icon={Plus} onClick={onNew} className="flex-1">New note</Button>
              {importButton}
            </div>
          ) : null}
          {hasNotes ? <SearchField label="Search notes" placeholder="Search notes" value={query} onValueChange={setQuery} /> : null}
        </div>
      ) : null}
      {body}
    </aside>
  );
}
