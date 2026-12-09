import { useMemo, useRef } from "react";
import { CircleAlert, Copy, History, Pencil, Pin, RotateCcw, Trash2 } from "lucide-react";
import { formatDateTime, formatRelative } from "@big-brain/shared";
import type { ProjectNote } from "@big-brain/types";
import { Avatar, Button, EmptyState, LoadingRegion, Select, Skeleton, useToast } from "@big-brain/ui";
import { ApiError } from "@big-brain/api-client";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { toggleTask } from "@/shared/markdown/markdown-toggle";
import { outline } from "@/shared/markdown/markdown-outline";
import { LazyMarkdownView } from "@/shared/markdown/markdown-view.lazy";
import { SHARE_OPTIONS, ShareBadge } from "./note-meta";

export interface ReaderProps {
  projectId: string;
  noteId: string;
  /** Bumped by the tab after a save, so the note loads again. */
  refreshKey: number;
  onBack: () => void;
  onEdit: (note: ProjectNote) => void;
  onHistory: (note: ProjectNote) => void;
  /** The note changed here (pin, share, task tick): the list should refresh. */
  onChanged: () => void;
  onDeleted: (note: ProjectNote) => void;
}

function TableOfContents({ source }: { source: string }) {
  const items = useMemo(() => outline(source), [source]);
  if (items.length < 3) return null;
  const min = Math.min(...items.map((i) => i.level));
  return (
    <nav aria-label="On this page" className="sticky top-4 hidden max-h-[70vh] w-52 shrink-0 self-start overflow-y-auto xl:block">
      <p className="type-label mb-2 text-text-muted">On this page</p>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
        {items.map((h, i) => (
          <li key={`${h.id}-${i}`} style={{ paddingLeft: `${(h.level - min) * 0.75}rem` }}>
            <a
              href={`#${h.id}`}
              className="type-meta block rounded-control px-1.5 py-1 text-text-muted hover:text-accent-text"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById(h.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function NoteReader({ projectId, noteId, refreshKey, onBack, onEdit, onHistory, onChanged, onDeleted }: ReaderProps) {
  const { toast } = useToast();
  const res = useResource(() => api.projects.notes.get(projectId, noteId), [projectId, noteId, refreshKey]);
  const saving = useRef(false);

  if (res.status === "loading") {
    return (
      <LoadingRegion label="Loading note" className="flex flex-col gap-3">
        <Skeleton width="60%" height={28} />
        <Skeleton width="30%" />
        <Skeleton shape="block" height={220} />
      </LoadingRegion>
    );
  }
  if (res.status === "error") {
    const gone = res.error.code === "not_found";
    return (
      <EmptyState
        alert
        icon={CircleAlert}
        title={gone ? "This note is not available" : "Could not load this note"}
        headingLevel={2}
        action={gone ? <Button onClick={onBack}>Back to notes</Button> : <Button icon={RotateCcw} onClick={res.reload}>Retry</Button>}
      >
        {gone ? "It may have been deleted." : res.error.message}
      </EmptyState>
    );
  }
  const note = res.data;

  async function patch(change: { pinned?: boolean; editableByOthers?: boolean }, onFail?: () => void) {
    try {
      const updated = await api.projects.notes.update(projectId, note.id, { ...change, expectedVersion: note.version });
      res.setData(updated);
      onChanged();
    } catch (e) {
      onFail?.();
      failToast(e);
    }
  }

  function failToast(e: unknown) {
    if (e instanceof ApiError && e.code === "conflict") {
      toast({ title: "This note changed since you opened it.", tone: "danger", action: { label: "Reload note", onClick: res.reload } });
    } else {
      toast({ title: e instanceof ApiError ? e.message : "Something went wrong. Try again.", tone: "danger" });
    }
  }

  async function tick(index: number, checked: boolean) {
    if (!note.canEdit || saving.current) return;
    saving.current = true;
    const before = note;
    res.setData({ ...before, body: toggleTask(before.body, index, checked) });
    try {
      const updated = await api.projects.notes.update(projectId, before.id, { body: toggleTask(before.body, index, checked), expectedVersion: before.version });
      res.setData(updated);
      onChanged();
    } catch (e) {
      res.setData(before);
      failToast(e);
    } finally {
      saving.current = false;
    }
  }

  async function remove() {
    try {
      await api.projects.notes.remove(projectId, note.id);
      onDeleted(note);
    } catch (e) {
      failToast(e);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(note.body);
      toast({ title: "Markdown copied" });
    } catch {
      toast({ title: "Could not copy. Select the text and copy it.", tone: "danger" });
    }
  }

  return (
    <div className="flex min-w-0 gap-6">
      <article className="min-w-0 flex-1">
        <Button variant="ghost" size="sm" className="mb-2 lg:hidden" onClick={onBack}>
          Back to notes
        </Button>
        <h2 className="type-page-title m-0 break-words">{note.title}</h2>
        <div className="type-meta mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Avatar name={note.author.name} src={note.author.avatarUrl} size="sm" />
            {note.author.name}
          </span>
          <time dateTime={note.updatedAt} title={formatDateTime(note.updatedAt)}>
            Edited {formatRelative(note.updatedAt)}
          </time>
          <ShareBadge note={note} />
        </div>

        <ReaderActions note={note} onEdit={() => onEdit(note)} onCopy={copy} onHistory={() => onHistory(note)} onPin={() => patch({ pinned: !note.pinned })} onDelete={remove} />

        {note.canManage ? (
          <div className="mt-3 max-w-sm">
            <Select
              label="Who can edit"
              value={note.editableByOthers ? "all" : "me"}
              options={SHARE_OPTIONS}
              onChange={(e) => void patch({ editableByOthers: e.target.value === "all" })}
            />
          </div>
        ) : null}
        {!note.canEdit ? <p className="type-meta mt-3 text-text-muted">Only {note.author.name} can edit this note.</p> : null}

        <div className="mt-5">
          <LazyMarkdownView source={note.body} onToggleTask={note.canEdit ? tick : undefined} />
        </div>
      </article>
      <TableOfContents source={note.body} />
    </div>
  );
}

function ReaderActions({ note, onEdit, onCopy, onHistory, onPin, onDelete }: { note: ProjectNote; onEdit: () => void; onCopy: () => void; onHistory: () => void; onPin: () => void; onDelete: () => void }) {
  return (
    <div className="mt-4 flex flex-wrap items-center gap-2" role="toolbar" aria-label="Note actions">
      {note.canEdit ? <Button icon={Pencil} onClick={onEdit}>Edit note</Button> : null}
      <Button variant="secondary" icon={Copy} onClick={onCopy}>Copy Markdown</Button>
      {note.canEdit ? (
        <Button variant="secondary" icon={Pin} onClick={onPin}>
          {note.pinned ? "Unpin note" : "Pin note"}
        </Button>
      ) : null}
      <Button variant="secondary" icon={History} onClick={onHistory}>Version history</Button>
      {note.canManage ? <Button variant="secondary" icon={Trash2} onClick={onDelete}>Delete note</Button> : null}
    </div>
  );
}

