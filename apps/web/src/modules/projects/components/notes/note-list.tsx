import { useMemo, useState } from "react";
import { CircleAlert, Upload, Lock, ScrollText, Pin, Plus, RotateCcw, SearchX } from "lucide-react";
import { formatRelative } from "@big-brain/shared";
import type { ProjectNoteSummary } from "@big-brain/types";
import { Avatar, Button, cx, EmptyState, LoadingRegion, SearchField, Skeleton } from "@big-brain/ui";
import type { ResourceResult } from "@/shared/data/use-resource";
import { filterNotes, groupNotes } from "./note-filter";
import { previewWithoutTitle } from "./note-text";

export interface ListProps {
  notes: ResourceResult<ProjectNoteSummary[]>;
  selectedId: string | null;
  canCreate: boolean;
  onSelect: (id: string) => void;
  onNew: () => void;
  /** Opens the file picker for Import .md file. */
  onPickFile: () => void;
  className?: string;
}

/**
 * One note in the list, built on the app's list row (bb-listrow: FUI's tone bar and tick, Standard's rounded row):
 * the title with when it was edited, two lines of preview, and the author. Pinned notes carry the pin.
 */
function Row({ note, selected, onSelect }: { note: ProjectNoteSummary; selected: boolean; onSelect: () => void }) {
  const preview = previewWithoutTitle(note.preview, note.title);
  return (
    <li>
      <button
        type="button"
        aria-current={selected ? "true" : undefined}
        onClick={onSelect}
        className={cx("bb-listrow bb-notes__row", note.pinned && "is-due-soon", selected && "is-current")}
      >
        <span className="bb-notes__rowtop">
          <span className="bb-row__title bb-notes__rowtitle">{note.title}</span>
          <time dateTime={note.updatedAt} className="bb-notes__rowtime">
            {formatRelative(note.updatedAt)}
          </time>
        </span>
        {preview ? <span className="bb-notes__rowpreview">{preview}</span> : null}
        <span className="bb-row__meta bb-notes__rowmeta">
          <Avatar name={note.author.name} src={note.author.avatarUrl} size="sm" />
          <span className="truncate">{note.author.name}</span>
          {note.pinned ? <Pin className="bb-ico ml-auto shrink-0" aria-label="Pinned" /> : null}
          {note.locked ? <Lock className={cx("bb-ico shrink-0", !note.pinned && "ml-auto")} aria-label="Locked" /> : null}
          {!note.editableByOthers && !note.canEdit ? <Lock className={cx("bb-ico shrink-0", !note.pinned && "ml-auto")} aria-label="View only" /> : null}
        </span>
      </button>
    </li>
  );
}

/** The list column of the notes card: search, then the notes. New note and Import sit in the card's header. */
export function NoteList({ notes, selectedId, canCreate, onSelect, onNew, onPickFile, className }: ListProps) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => groupNotes(notes.status === "ready" ? filterNotes(notes.data, query) : []), [notes, query]);
  const hasNotes = notes.status === "ready" && notes.data.length > 0;

  let body;
  if (notes.status === "loading") {
    body = (
      <LoadingRegion label="Loading notes" className="flex flex-col gap-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex flex-col gap-1.5 py-2.5">
            <Skeleton width="70%" />
            <Skeleton />
            <Skeleton width="40%" />
          </div>
        ))}
      </LoadingRegion>
    );
  } else if (notes.status === "error") {
    body = (
      <EmptyState alert icon={CircleAlert} title="Could not load notes" headingLevel={3} action={<Button icon={RotateCcw} onClick={notes.reload}>Retry</Button>}>
        {notes.error.message}
      </EmptyState>
    );
  } else if (notes.data.length === 0) {
    body = (
      <EmptyState
        icon={ScrollText}
        title="No notes yet"
        headingLevel={3}
        action={canCreate ? <Button icon={Plus} onClick={onNew}>New note</Button> : undefined}
        secondaryAction={canCreate ? <Button variant="secondary" icon={Upload} onClick={onPickFile}>Import .md file</Button> : undefined}
      >
        {canCreate ? "Paste Markdown or write a note for this project. You can also drop a .md file here." : "Notes written for this project appear here."}
      </EmptyState>
    );
  } else if (groups.pinned.length + groups.others.length === 0) {
    body = (
      <EmptyState icon={SearchX} title="No notes match" headingLevel={3}>
        Try a different word.
      </EmptyState>
    );
  } else {
    body = (
      <div className="flex flex-col gap-1">
        {groups.pinned.length ? (
          <section aria-label="Pinned notes">
            <h3 className="bb-notes__group">
              <Pin className="bb-ico" aria-hidden />
              Pinned
              <span className="bb-notes__groupcount">{groups.pinned.length}</span>
            </h3>
            <ul className="bb-notes__rows">
              {groups.pinned.map((n) => <Row key={n.id} note={n} selected={n.id === selectedId} onSelect={() => onSelect(n.id)} />)}
            </ul>
          </section>
        ) : null}
        {groups.others.length ? (
          <section aria-label={groups.pinned.length ? "Other notes" : "Notes"}>
            {groups.pinned.length ? (
              <h3 className="bb-notes__group">
                Notes
                <span className="bb-notes__groupcount">{groups.others.length}</span>
              </h3>
            ) : null}
            <ul className="bb-notes__rows">
              {groups.others.map((n) => <Row key={n.id} note={n} selected={n.id === selectedId} onSelect={() => onSelect(n.id)} />)}
            </ul>
          </section>
        ) : null}
      </div>
    );
  }

  return (
    <aside aria-label="Note list" className={cx("bb-notes__side", className)}>
      {hasNotes ? <SearchField label="Search notes" placeholder="Search notes" value={query} onValueChange={setQuery} className="w-full" /> : null}
      <div className="bb-notes__list">{body}</div>
    </aside>
  );
}
