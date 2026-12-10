"use client";

import { useState, type CSSProperties, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { Download, ExternalLink, FileText, FolderInput, FolderOpen, FolderPlus, FolderUp, Grid2x2, List, Lock, Pencil, Trash2 } from "lucide-react";
import { formatDate, formatShortDate } from "@big-brain/shared";
import type { HubItem, Project, ProjectEntryRef, ProjectExplorerEntry, ProjectExplorerView, ProjectFile, ProjectFolder } from "@big-brain/types";
import { Alert, Button, EmptyState, formatFileSize, Modal, SegmentedControl, useToast, type MenuEntry } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { ContextMenu, type ContextPoint } from "@/modules/documents/components/explorer/context-menu";
import { FolderNameDialog, MoveDialog } from "@/modules/documents/components/explorer/explorer-dialogs";
import { EntryMenu, FolderEntry } from "@/modules/documents/components/explorer/explorer-entries";
import { FolderTree } from "@/modules/documents/components/explorer/explorer-tree";
import { Trail } from "@/modules/documents/components/explorer/explorer-view";
import { folderAndBelow, startDrag, useDropTarget, useExplorerDensity, type DragPayload } from "@/modules/documents/lib/explorer";
import { fileTypeLabel } from "../../lib/project";
import { FileIcon } from "../bits";

/** The Files tab's top level. */
export const FILES_ROOT = "Files";

type Payload = DragPayload<ProjectEntryRef>;
type Dialog =
  | { type: "new" }
  | { type: "rename"; folder: ProjectFolder }
  | { type: "delete"; folder: ProjectFolder }
  | { type: "move"; folder: ProjectFolder }
  | { type: "move-entry"; item: ProjectEntryRef; title: string };

const fail = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "2 folders · 3 files · 1 document": what sits directly in a folder. */
function folderWords(f: ProjectFolder): string {
  const parts = [f.folderCount ? plural(f.folderCount, "folder") : null, f.fileCount ? plural(f.fileCount, "file") : null, f.documentCount ? plural(f.documentCount, "document") : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Empty";
}

export interface ProjectExplorerProps {
  project: Project;
  view: ProjectExplorerView;
  loading: boolean;
  /** People who can edit the project make folders and file things into them. */
  canEdit: boolean;
  /** Load the folder again after a change. */
  refresh: () => void;
  onFolder: (folderId: string | null) => void;
  onDownloadFile: (file: ProjectFile) => void;
  onDeleteFile: (file: ProjectFile) => void;
  onDownloadDocument: (document: HubItem) => void;
}

/**
 * The Files tab as an explorer, like the Documents page's: the project's folders (shared by everyone in it) with its
 * files, and its documents from the Documents page. Folders only file things; moving a document here changes
 * nothing on the Documents page.
 */
export function ProjectExplorer({ project, view, loading, canEdit, refresh, onFolder, onDownloadFile, onDeleteFile, onDownloadDocument }: ProjectExplorerProps) {
  const { toast } = useToast();
  const { can } = useViewer();
  const router = useRouter();
  const [density, setDensity] = useExplorerDensity();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [context, setContext] = useState<ContextPoint | null>(null);
  const here = view.folderId ? view.folders.find((f) => f.id === view.folderId) : undefined;
  const subfolders = view.folders.filter((f) => f.parentId === view.folderId);

  const run = async (work: () => Promise<unknown>, done?: string) => {
    try {
      await work();
      refresh();
      if (done) toast({ title: done });
    } catch (e) {
      toast({ tone: "danger", title: "That did not work", description: fail(e) });
    }
  };
  const place = (items: ProjectEntryRef[], folderId: string | null, said: string) => run(() => api.projects.placeInFolder(project.id, { items, folderId }), said);

  const drop = (folderId: string | null, payload: Payload) => {
    if (!canEdit) return;
    if (payload.kind === "files") {
      if (folderId === view.folderId) return;
      void place(payload.items, folderId, folderId ? "Moved into the folder" : "Moved to the top level");
    } else if (payload.id !== folderId) {
      void run(() => api.projects.updateFolder(project.id, payload.id, { parentId: folderId }), folderId ? "Folder moved" : "Folder moved to the top level");
    }
  };
  const rootDrop = useDropTarget<ProjectEntryRef>(canEdit, (payload) => drop(view.folderId, payload));

  const onContext = (event: MouseEvent, items: MenuEntry[]) => {
    if (items.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    setContext({ x: event.clientX, y: event.clientY, items });
  };

  const folderMenu = (f: ProjectFolder): MenuEntry[] => [
    { id: "open", label: "Open", icon: FolderOpen, onSelect: () => onFolder(f.id) },
    ...(canEdit
      ? ([
          { id: "rename", label: "Rename", icon: Pencil, onSelect: () => setDialog({ type: "rename", folder: f }) },
          { id: "move", label: "Move to...", icon: FolderInput, onSelect: () => setDialog({ type: "move", folder: f }) },
          { id: "sep", kind: "separator" },
          { id: "delete", label: "Delete folder", icon: Trash2, danger: true, onSelect: () => setDialog({ type: "delete", folder: f }) },
        ] as MenuEntry[])
      : []),
  ];

  const filing = (ref: ProjectEntryRef, title: string): MenuEntry[] =>
    canEdit
      ? [
          { id: "move", label: "Move to...", icon: FolderInput, onSelect: () => setDialog({ type: "move-entry", item: ref, title }) },
          ...(view.folderId ? [{ id: "out", label: "Take out of this folder", icon: FolderUp, onSelect: () => void place([ref], null, "Moved to the top level") }] : []),
        ]
      : [];

  const entryMenu = (entry: ProjectExplorerEntry): MenuEntry[] => {
    if (entry.kind === "file") {
      const f = entry.file;
      return [
        ...(f.fileId ? [{ id: "download", label: "Download", icon: Download, onSelect: () => onDownloadFile(f) }] : []),
        ...filing({ kind: "file", id: f.id }, f.name),
        ...(f.canDelete ? ([{ id: "sep", kind: "separator" }, { id: "delete", label: "Delete file", icon: Trash2, danger: true, onSelect: () => onDeleteFile(f) }] as MenuEntry[]) : []),
      ];
    }
    const d = entry.document;
    return [
      ...(d.file ? [{ id: "download", label: "Download", icon: Download, onSelect: () => onDownloadDocument(d) }] : []),
      ...(can("admin") ? [{ id: "hub", label: "Open in Documents", icon: ExternalLink, onSelect: () => router.push(`${routes.documents}?open=library:${encodeURIComponent(d.id)}`) }] : []),
      ...filing({ kind: "document", id: d.id }, d.title),
    ];
  };

  const emptyMenu: MenuEntry[] = canEdit ? [{ id: "new", label: "New folder", icon: FolderPlus, onSelect: () => setDialog({ type: "new" }) }] : [];
  const empty = subfolders.length === 0 && view.entries.length === 0;

  return (
    <div className="bb-explorer bb-panel bb-cut bb-pexplorer">
      <div className="bb-explorer__bar">
        <Trail<ProjectEntryRef> view={{ folders: view.folders, folderId: view.folderId, readOnly: !canEdit }} label={FILES_ROOT} onGo={onFolder} onDropTo={drop} />
        <div className="bb-explorer__tools">
          <SegmentedControl
            label="Folder view"
            size="sm"
            value={density}
            onValueChange={setDensity}
            options={[
              { value: "list", label: "List", icon: List },
              { value: "icons", label: "Icons", icon: Grid2x2 },
            ]}
          />
          {canEdit ? (
            <Button size="sm" icon={FolderPlus} onClick={() => setDialog({ type: "new" })}>
              New folder
            </Button>
          ) : null}
        </div>
      </div>

      <div className="bb-explorer__body">
        <div className="bb-explorer__side">
          <FolderTree<ProjectEntryRef> folders={view.folders} folderId={view.folderId} rootLabel={FILES_ROOT} canDrop={canEdit} onOpen={onFolder} onDropTo={drop} />
        </div>
        <div className={`bb-explorer__main${rootDrop.over ? " is-over" : ""}`} aria-busy={loading} onContextMenu={(event) => onContext(event, emptyMenu)} {...rootDrop.props}>
          {empty ? (
            <EmptyState
              icon={FolderUp}
              title={here ? `${here.name} is empty` : "No files yet"}
              action={
                canEdit ? (
                  <Button icon={FolderPlus} onClick={() => setDialog({ type: "new" })}>
                    New folder
                  </Button>
                ) : undefined
              }
            >
              {canEdit
                ? here
                  ? "Drop files above to upload them here, or drag files and folders in."
                  : "Drop files above to upload them, and make folders to sort them. Everyone in the project sees the same folders."
                : "Files uploaded to the project and its documents appear here."}
            </EmptyState>
          ) : (
            <ul className={`bb-xlist${density === "icons" ? " is-icons" : ""}`}>
              {subfolders.map((f) => (
                <FolderEntry<ProjectEntryRef>
                  key={f.id}
                  folder={f}
                  canEdit={canEdit}
                  subtitle={folderWords(f)}
                  menu={folderMenu(f)}
                  onContext={onContext}
                  onOpen={() => onFolder(f.id)}
                  onDropTo={(payload) => drop(f.id, payload)}
                />
              ))}
              {view.entries.map((entry) => (
                <EntryRow
                  key={`${entry.kind}:${entry.id}`}
                  entry={entry}
                  canEdit={canEdit}
                  menu={entryMenu(entry)}
                  onContext={onContext}
                  onOpen={() => (entry.kind === "file" ? onDownloadFile(entry.file) : onDownloadDocument(entry.document))}
                />
              ))}
            </ul>
          )}
          {view.total > view.entries.length ? (
            <p className="bb-muted type-meta m-0 px-3 pb-3">
              Showing the first {view.entries.length} of {view.total}. Move some into folders to see the rest.
            </p>
          ) : null}
        </div>
      </div>

      <ContextMenu point={context} onClose={() => setContext(null)} />

      {dialog?.type === "new" ? (
        <FolderNameDialog
          parentName={here?.name ?? FILES_ROOT}
          onClose={() => setDialog(null)}
          onSave={async (name) => {
            const created = await api.projects.createFolder(project.id, { name, parentId: view.folderId });
            refresh();
            toast({ title: `Folder "${created.name}" created` });
          }}
        />
      ) : null}
      {dialog?.type === "rename" ? (
        <FolderNameDialog
          folder={dialog.folder}
          onClose={() => setDialog(null)}
          onSave={async (name) => {
            await api.projects.updateFolder(project.id, dialog.folder.id, { name });
            refresh();
          }}
        />
      ) : null}
      {dialog?.type === "move" ? (
        <MoveDialog
          title={`Move "${dialog.folder.name}" to`}
          folders={view.folders}
          rootLabel={`${FILES_ROOT} (top level)`}
          disabledIds={folderAndBelow(view.folders, dialog.folder.id)}
          currentId={dialog.folder.parentId}
          onClose={() => setDialog(null)}
          onPick={async (parentId) => {
            await api.projects.updateFolder(project.id, dialog.folder.id, { parentId });
            refresh();
            toast({ title: "Folder moved" });
          }}
        />
      ) : null}
      {dialog?.type === "move-entry" ? (
        <MoveDialog
          title={`Move "${dialog.title}" to`}
          folders={view.folders}
          rootLabel={`${FILES_ROOT} (top level)`}
          currentId={view.folderId}
          onClose={() => setDialog(null)}
          onPick={async (folderId) => {
            await api.projects.placeInFolder(project.id, { items: [dialog.item], folderId });
            refresh();
            toast({ title: folderId ? "Moved into the folder" : "Moved to the top level" });
          }}
        />
      ) : null}
      {dialog?.type === "delete" ? (
        <DeleteProjectFolderDialog
          project={project}
          folder={dialog.folder}
          folders={view.folders}
          onClose={() => setDialog(null)}
          onDeleted={(gone) => {
            // Deleting the folder you are in goes up a level.
            if (folderAndBelow(view.folders, dialog.folder.id).has(view.folderId ?? "")) onFolder(dialog.folder.parentId);
            refresh();
            const said = [gone.files ? `${plural(gone.files, "file")} deleted` : null, gone.documents ? `${plural(gone.documents, "document")} moved to the top level` : null].filter(Boolean).join(". ");
            toast({ title: `Folder "${dialog.folder.name}" deleted`, description: said || undefined });
          }}
        />
      ) : null}
    </div>
  );
}

/** A project file or document in the list: drag it onto a folder to file it. */
function EntryRow({ entry, canEdit, menu, onContext, onOpen }: { entry: ProjectExplorerEntry; canEdit: boolean; menu: MenuEntry[]; onContext: (event: MouseEvent, items: MenuEntry[]) => void; onOpen: () => void }) {
  const ref: ProjectEntryRef = { kind: entry.kind, id: entry.id };
  const title = entry.kind === "file" ? entry.file.name : entry.document.title;
  const sub =
    entry.kind === "file"
      ? [`${fileTypeLabel(entry.file.name)}, ${formatFileSize(entry.file.sizeBytes)}`, entry.file.uploadedBy.name, formatShortDate(entry.file.uploadedAt), entry.file.cards.length ? `On ${plural(entry.file.cards.length, "card")}` : null]
      : ["From Documents", entry.document.counterparty, entry.document.file ? formatFileSize(entry.document.file.size) : "No file yet", formatDate(entry.document.date)];
  return (
    <li
      className="bb-xentry"
      draggable={canEdit}
      onDragStart={canEdit ? (event) => startDrag<ProjectEntryRef>(event, { kind: "files", items: [ref] }) : undefined}
      onContextMenu={(event) => onContext(event, menu)}
    >
      <button type="button" className="bb-xentry__main" onClick={onOpen}>
        {entry.kind === "file" ? (
          <FileIcon mimeType={entry.file.mimeType} name={entry.file.name} />
        ) : (
          <span className="bb-icon-tile" style={{ "--tone": "var(--accent)" } as CSSProperties} aria-hidden>
            <FileText className="bb-ico" aria-hidden />
          </span>
        )}
        <span className="bb-xentry__text">
          <span className="bb-xentry__name">
            <span className="truncate">{title}</span>
            {entry.kind === "document" && entry.document.confidential ? <Lock className="bb-ico shrink-0 text-attention" aria-label="Confidential" /> : null}
          </span>
          <span className="bb-muted type-meta bb-xentry__sub">{sub.filter(Boolean).join(" · ")}</span>
        </span>
      </button>
      <EntryMenu label={title} items={menu} />
    </li>
  );
}

/**
 * Confirms deleting a folder. When it (or a folder inside it) holds project files, it says they are deleted too and
 * asks for that; documents from the Documents page are never deleted, they go back to the top level.
 */
function DeleteProjectFolderDialog({
  project,
  folder,
  folders,
  onClose,
  onDeleted,
}: {
  project: Project;
  folder: ProjectFolder;
  folders: ProjectFolder[];
  onClose: () => void;
  onDeleted: (gone: { folders: number; files: number; documents: number }) => void;
}) {
  const ids = folderAndBelow(folders, folder.id);
  const inside = folders.filter((f) => ids.has(f.id));
  const files = inside.reduce((n, f) => n + f.fileCount, 0);
  const documents = inside.reduce((n, f) => n + f.documentCount, 0);
  const [run, { busy, error }] = useAction(() => api.projects.deleteFolder(project.id, folder.id, { deleteFiles: files > 0 }));
  const more = ids.size > 1 ? ` and the ${plural(ids.size - 1, "folder")} inside it` : "";
  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      role="alertdialog"
      icon={Trash2}
      title={`Delete the folder "${folder.name}"?`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Keep folder
          </Button>
          <Button
            variant="danger"
            icon={Trash2}
            busy={busy}
            busyLabel="Deleting..."
            onClick={() =>
              void run().then((gone) => {
                if (!gone) return;
                onClose();
                onDeleted(gone);
              })
            }
          >
            {files > 0 ? `Delete folder and ${plural(files, "file")}` : "Delete folder"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="m-0">This removes the folder{more}.</p>
        {files > 0 ? (
          <Alert tone="danger" title={`${plural(files, "file")} will be deleted`}>
            {files === 1 ? "The file in it leaves" : "The files in it leave"} the project&apos;s Files and {files === 1 ? "comes" : "come"} off every card {files === 1 ? "it is" : "they are"} on. Only files you uploaded can be deleted, unless you are an Admin.
          </Alert>
        ) : null}
        {documents > 0 ? (
          <p className="m-0 flex items-start gap-2">
            <Lock className="bb-ico mt-0.5 shrink-0" aria-hidden />
            <span>
              {documents === 1 ? "The document from the Documents page is not deleted. It goes" : `The ${documents} documents from the Documents page are not deleted. They go`} back to the top level of Files.
            </span>
          </p>
        ) : null}
        {files === 0 && documents === 0 ? <p className="m-0 bb-muted">It holds no files.</p> : null}
        {error ? (
          <Alert tone="danger" title="Could not delete the folder">
            {error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
