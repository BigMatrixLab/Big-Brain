import { useCallback, useMemo, useRef, useState } from "react";
import { ArrowLeft, ChevronDown, CircleAlert, Copy, Ellipsis, History, List, Pencil, Pin, RotateCcw, Trash2 } from "lucide-react";
import { formatDateTime, formatRelative } from "@big-brain/shared";
import type { PersonRef, ProjectNote } from "@big-brain/types";
import { Avatar, Button, EmptyState, IconButton, LoadingRegion, Menu, Skeleton, useToast } from "@big-brain/ui";
import { ApiError } from "@big-brain/api-client";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { FilePreviewDrawer } from "@/shared/files/file-preview-drawer";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { toggleTask } from "@/shared/markdown/markdown-toggle";
import { outline } from "@/shared/markdown/markdown-outline";
import { LazyMarkdownView } from "@/shared/markdown/markdown-view.lazy";
import { LockControl, LockedBadge } from "./note-lock";
import { ShareBadge, ShareMenu } from "./note-meta";
import { useViewer } from "@/shared/session/viewer";
import { withoutLeadingTitle } from "./note-text";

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
  /** The project's members, for choosing who can see a locked note. */
  people: PersonRef[];
}

function TableOfContents({ source }: { source: string }) {
  const items = useMemo(() => outline(source), [source]);
  if (items.length < 3) return null;
  const min = Math.min(...items.map((i) => i.level));
  return (
    <details className="bb-notes__toc group">
      <summary className="type-ui flex min-h-9 cursor-pointer list-none items-center gap-2 px-3 py-1.5 text-text-muted hover:text-text pointer-coarse:min-h-11 [&::-webkit-details-marker]:hidden">
        <List className="bb-ico" aria-hidden />
        On this page
        <span className="type-meta">({items.length})</span>
        <ChevronDown className="bb-ico ml-auto transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <nav aria-label="On this page" className="max-h-64 overflow-y-auto border-t border-separator px-2 py-2">
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {items.map((h, i) => (
            <li key={`${h.id}-${i}`} style={{ paddingLeft: `${(h.level - min) * 0.75}rem` }}>
              <a
                href={`#${h.id}`}
                className="type-ui block rounded-control px-2 py-1 hover:bg-hover hover:text-accent-text"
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
    </details>
  );
}

export function NoteReader({ projectId, noteId, refreshKey, onBack, onEdit, onHistory, onChanged, onDeleted, people }: ReaderProps) {
  const { toast } = useToast();
  const viewerId = useViewer().viewer.id;
  const res = useResource(() => api.projects.notes.get(projectId, noteId), [projectId, noteId, refreshKey]);
  const saving = useRef(false);
  const { download } = useDownloadFile();
  const [viewing, setViewing] = useState<{ id: string; name: string } | null>(null);
  const openImage = useCallback((id: string, name: string) => setViewing({ id, name }), []);

  if (res.status === "loading") {
    return (
      <LoadingRegion label="Loading note" className="bb-notes__body flex flex-col gap-3">
        <Skeleton width="60%" height={28} />
        <Skeleton width="30%" />
        <Skeleton shape="block" height={220} />
      </LoadingRegion>
    );
  }
  if (res.status === "error") {
    const gone = res.error.code === "not_found";
    return (
      <div className="bb-notes__blank">
      <EmptyState
        alert
        icon={CircleAlert}
        title={gone ? "This note is not available" : "Could not load this note"}
        headingLevel={2}
        action={gone ? <Button onClick={onBack}>Back to notes</Button> : <Button icon={RotateCcw} onClick={res.reload}>Retry</Button>}
      >
        {gone ? "It may have been deleted." : res.error.message}
      </EmptyState>
      </div>
    );
  }
  const note = res.data;

  async function patch(change: { pinned?: boolean; editableByOthers?: boolean; visibleTo?: string[] | null }, onFail?: () => void) {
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

  const shown = withoutLeadingTitle(note.body, note.title);

  return (
    <article className="bb-notes__page">
      {/* Stays at the top while the note scrolls: who can edit, then the note's actions. */}
      <div className="bb-notes__bar">
        <Button variant="ghost" size="sm" icon={ArrowLeft} className="-ml-1 lg:hidden" onClick={onBack}>
          Back to notes
        </Button>
        {note.canManage ? <ShareMenu editableByOthers={note.editableByOthers} onChange={(others) => void patch({ editableByOthers: others })} /> : <ShareBadge note={note} />}
        {note.author.id === viewerId ? (
          <LockControl note={note} people={people} onChange={(visibleTo) => patch({ visibleTo })} />
        ) : note.locked ? (
          <LockedBadge />
        ) : null}
        <span className="ml-auto" />
        <ReaderActions note={note} onEdit={() => onEdit(note)} onCopy={copy} onHistory={() => onHistory(note)} onPin={() => patch({ pinned: !note.pinned })} onDelete={remove} />
      </div>

      <div className="bb-notes__body">
        <header className="flex flex-col gap-3">
          {note.pinned ? (
            <span className="bb-notes__eyebrow inline-flex items-center gap-1.5">
              <Pin className="bb-ico" aria-hidden />
              Pinned
            </span>
          ) : null}
          <h2 className="bb-notes__title">{note.title}</h2>
          <div className="type-meta flex flex-wrap items-center gap-x-2 gap-y-1 text-text-muted">
            <span className="inline-flex items-center gap-1.5 text-text">
              <Avatar name={note.author.name} src={note.author.avatarUrl} size="sm" />
              {note.author.name}
            </span>
            <span aria-hidden>·</span>
            <time dateTime={note.updatedAt} title={formatDateTime(note.updatedAt)}>
              Edited {formatRelative(note.updatedAt)}
            </time>
            {!note.canEdit ? (
              <>
                <span aria-hidden>·</span>
                <span>Only {note.author.name} can edit this note</span>
              </>
            ) : null}
          </div>
        </header>

        <TableOfContents source={shown} />

        <div className="bb-notes__text">
          <LazyMarkdownView source={shown} onToggleTask={note.canEdit ? (i, c) => void tick(i, c) : undefined} onOpenImage={openImage} />
        </div>
      </div>
      <FilePreviewDrawer
        open={viewing !== null}
        onClose={() => setViewing(null)}
        // Only pictures get into a note, so the kind is known without asking for the file's record.
        file={viewing ? { ...viewing, mimeType: "image/png", sizeBytes: 0 } : null}
        getUrl={() => api.files.url(viewing?.id ?? "")}
        onDownload={() => (viewing ? download(viewing.id, viewing.name, () => api.files.url(viewing.id, { download: true })) : undefined)}
      />
    </article>
  );
}

function ReaderActions({ note, onEdit, onCopy, onHistory, onPin, onDelete }: { note: ProjectNote; onEdit: () => void; onCopy: () => void; onHistory: () => void; onPin: () => void; onDelete: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-1" role="toolbar" aria-label="Note actions">
      {note.canEdit ? (
        <Button size="sm" icon={Pencil} onClick={onEdit} className="mr-1">
          Edit
        </Button>
      ) : null}
      {note.canEdit ? <IconButton label={note.pinned ? "Unpin note" : "Pin note"} icon={Pin} pressed={note.pinned} onClick={onPin} /> : null}
      <IconButton label="Version history" icon={History} onClick={onHistory} />
      <Menu
        label="More note actions"
        align="end"
        trigger={<IconButton label="More note actions" icon={Ellipsis} />}
        items={[
          { id: "copy", label: "Copy Markdown", icon: Copy, onSelect: onCopy },
          ...(note.canManage ? [{ id: "sep", kind: "separator" as const }, { id: "delete", label: "Delete note", icon: Trash2, danger: true, onSelect: onDelete }] : []),
        ]}
      />
    </div>
  );
}
