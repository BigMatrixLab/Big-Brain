"use client";

import { useRef, useState, type MouseEvent } from "react";
import { ChevronRight, CircleAlert, Eye, FolderInput, FolderOpen, FolderPlus, FolderUp, Grid2x2, Info, List, Lock, Pencil, RotateCcw, Share2, Trash2 } from "lucide-react";
import type { ExplorerFolder, ExplorerShareOwner, ExplorerShares, ExplorerView as ExplorerViewData, HubItem, HubItemRef } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, Note, SegmentedControl, Skeleton, useToast, type MenuEntry } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { folderAndBelow, folderTrail, useDropTarget, useExplorerDensity, type DragPayload } from "../../lib/explorer";
import { ContextMenu, type ContextPoint } from "./context-menu";
import { DeleteFolderDialog, FolderNameDialog, MoveDialog, ShareDialog } from "./explorer-dialogs";
import { FileEntry, FolderEntry } from "./explorer-entries";
import { ExplorerTree } from "./explorer-tree";

export interface ExplorerProps {
  params: URLSearchParams;
  update: (patch: Record<string, string | null>) => void;
  /** Bump to load again, for example after an upload. */
  version: number;
  /** Opens a document the viewer can open (the page decides how). */
  onOpenFile: (item: HubItem) => void;
}

type Dialog =
  | { type: "new" }
  | { type: "rename"; folder: ExplorerFolder }
  | { type: "delete"; folder: ExplorerFolder }
  | { type: "move"; folder: ExplorerFolder }
  | { type: "move-file"; items: { kind: HubItem["kind"]; id: string }[]; title: string }
  | { type: "share"; shares: ExplorerShares };

const fail = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

/** The breadcrumb trail: whose explorer, then the folders down to this one. Each step takes dropped documents too. */
export function Trail<R = HubItemRef>({
  view,
  label,
  onGo,
  onDropTo,
}: {
  view: { folders: readonly ExplorerFolder[]; folderId: string | null; readOnly: boolean };
  label: string;
  onGo: (folderId: string | null) => void;
  onDropTo: (folderId: string | null, payload: DragPayload<R>) => void;
}) {
  const trail = folderTrail(view.folders, view.folderId);
  const steps: { id: string | null; name: string }[] = [{ id: null, name: label }, ...trail.map((f) => ({ id: f.id, name: f.name }))];
  return (
    <nav aria-label="Folder path" className="min-w-0">
      <ol className="bb-crumbs bb-xtrail min-w-0 flex-wrap">
        {steps.map((step, i) => (
          <TrailStep<R> key={step.id ?? "top"} step={step} last={i === steps.length - 1} first={i === 0} canDrop={!view.readOnly} onGo={onGo} onDropTo={onDropTo} />
        ))}
      </ol>
    </nav>
  );
}

function TrailStep<R>({
  step,
  last,
  first,
  canDrop,
  onGo,
  onDropTo,
}: {
  step: { id: string | null; name: string };
  last: boolean;
  first: boolean;
  canDrop: boolean;
  onGo: (id: string | null) => void;
  onDropTo: (id: string | null, payload: DragPayload<R>) => void;
}) {
  const { props, over } = useDropTarget<R>(canDrop && !last, (payload) => onDropTo(step.id, payload));
  return (
    <li className="flex min-w-0 items-center gap-2" {...props}>
      {first ? null : <ChevronRight className="bb-ico" aria-hidden />}
      {last ? (
        <span aria-current="page" className="min-w-0 truncate">
          {step.name}
        </span>
      ) : (
        <button type="button" className={`bb-xtrail__btn min-w-0 truncate${over ? " is-over" : ""}`} onClick={() => onGo(step.id)}>
          {step.name}
        </button>
      )}
    </li>
  );
}

/**
 * The explorer layout of the Documents page: your folders over the documents you can see, like a file explorer, and the
 * explorers other people shared with you (read-only). Folders only file things; no document is copied or moved.
 */
export function ExplorerLayout({ params, update, version, onOpenFile }: ExplorerProps) {
  const { viewer } = useViewer();
  const [local, setLocal] = useState(0);
  const refresh = () => setLocal((n) => n + 1);

  const ownerParam = params.get("explorer");
  const owner = ownerParam && ownerParam !== viewer.id ? ownerParam : null;
  const folder = params.get("folder");
  const data = useResource(() => api.documents.explorer({ owner: owner ?? undefined, folder }), [owner, folder, version, local]);
  const sharedOwners = useResource(() => api.documents.explorerSharedWithMe(), [version, local]);
  // Keep showing the last folder while the next one loads.
  const last = useRef<ExplorerViewData | null>(null);
  if (data.status === "ready") last.current = data.data;
  const view = data.status === "ready" ? data.data : data.status === "loading" ? last.current : null;

  const go = (ownerId: string | null, folderId: string | null) => update({ explorer: ownerId, folder: folderId });

  if (data.status === "error" && !view) {
    return (
      <div className="bb-panel bb-cut p-6">
        <EmptyState
          alert
          icon={CircleAlert}
          title="Could not open this explorer"
          className="bb-empty--danger"
          action={
            <>
              {owner || folder ? (
                <Button icon={FolderOpen} onClick={() => go(null, null)}>
                  My documents
                </Button>
              ) : null}
              <Button icon={RotateCcw} onClick={data.reload}>
                Retry
              </Button>
            </>
          }
        >
          {data.error.message}
        </EmptyState>
      </div>
    );
  }
  if (!view) {
    return (
      <div className="bb-panel bb-cut p-4">
        <LoadingRegion label="Loading your explorer" className="flex flex-col gap-3">
          <Skeleton width={220} />
          <Skeleton shape="block" height={220} />
        </LoadingRegion>
      </div>
    );
  }

  return <ExplorerContent view={view} owner={owner} loading={data.status === "loading"} sharedOwners={sharedOwners.data ?? []} refresh={refresh} update={update} onOpenFile={onOpenFile} />;
}

interface ContentProps {
  view: ExplorerViewData;
  owner: string | null;
  loading: boolean;
  sharedOwners: ExplorerShareOwner[];
  refresh: () => void;
  update: ExplorerProps["update"];
  onOpenFile: ExplorerProps["onOpenFile"];
}

function ExplorerContent({ view, owner, loading, sharedOwners, refresh, update, onOpenFile }: ContentProps) {
  const { toast } = useToast();
  const { viewer } = useViewer();
  const [density, setDensity] = useExplorerDensity();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [context, setContext] = useState<ContextPoint | null>(null);
  const go = (ownerId: string | null, folderId: string | null) => update({ explorer: ownerId, folder: folderId });
  const readOnly = view.readOnly;
  const ownerName = readOnly ? `${view.owner.name.split(" ")[0] ?? view.owner.name}'s documents` : "My documents";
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

  const place = (items: { kind: HubItem["kind"]; id: string }[], folderId: string | null, said: string) => run(() => api.documents.placeInExplorer({ items, folderId }), said);

  const drop = (folderId: string | null, payload: DragPayload) => {
    if (readOnly) return;
    if (payload.kind === "files") {
      if (folderId === view.folderId) return;
      void place(payload.items, folderId, folderId ? "Moved into the folder" : "Moved to the top level");
    } else if (payload.id !== folderId) {
      void run(() => api.documents.updateExplorerFolder(payload.id, { parentId: folderId }), folderId ? "Folder moved" : "Folder moved to the top level");
    }
  };
  const rootDrop = useDropTarget(!readOnly, (payload) => drop(view.folderId, payload));

  const openFile = (item: HubItem | null) => {
    if (!item) {
      toast({ title: "You cannot open this document", description: "Only people who could open it themselves can." });
      return;
    }
    onOpenFile(item);
  };

  const openShare = async () => {
    try {
      setDialog({ type: "share", shares: await api.documents.explorerShares() });
    } catch (e) {
      toast({ tone: "danger", title: "Could not load sharing", description: fail(e) });
    }
  };

  const folderMenu = (f: ExplorerFolder): MenuEntry[] => [
    { id: "open", label: "Open", icon: FolderOpen, onSelect: () => go(owner, f.id) },
    ...(readOnly
      ? []
      : ([
          { id: "rename", label: "Rename", icon: Pencil, onSelect: () => setDialog({ type: "rename", folder: f }) },
          { id: "move", label: "Move to...", icon: FolderInput, onSelect: () => setDialog({ type: "move", folder: f }) },
          { id: "sep", kind: "separator" },
          { id: "delete", label: "Delete folder", icon: Trash2, danger: true, onSelect: () => setDialog({ type: "delete", folder: f }) },
        ] as MenuEntry[])),
  ];

  const onContext = (event: MouseEvent, items: MenuEntry[]) => {
    if (items.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    setContext({ x: event.clientX, y: event.clientY, items });
  };
  const emptyMenu: MenuEntry[] = readOnly ? [] : [{ id: "new", label: "New folder", icon: FolderPlus, onSelect: () => setDialog({ type: "new" }) }];

  const removedBelow = (f: ExplorerFolder) => {
    const ids = folderAndBelow(view.folders, f.id);
    return { folders: ids.size, documents: view.folders.filter((x) => ids.has(x.id)).reduce((sum, x) => sum + x.itemCount, 0) };
  };

  const empty = subfolders.length === 0 && view.files.length === 0;

  return (
    <div className="bb-explorer bb-panel bb-cut">
      <div className="bb-explorer__bar">
        <Trail view={view} label={ownerName} onGo={(id) => go(owner, id)} onDropTo={drop} />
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
          {readOnly ? null : (
            <>
              <Button size="sm" icon={FolderPlus} onClick={() => setDialog({ type: "new" })}>
                New folder
              </Button>
              <Button size="sm" icon={Share2} onClick={() => void openShare()}>
                Share
              </Button>
            </>
          )}
        </div>
      </div>

      {readOnly ? (
        <div className="bb-explorer__note">
          <Note size="ui" icon={Info}>
            You are looking at {view.owner.name}&apos;s explorer. It is read-only. Documents you could not open yourself show as locked.
          </Note>
        </div>
      ) : null}

      <div className="bb-explorer__body">
        <div className="bb-explorer__side">
          <ExplorerTree view={view} sharedOwners={sharedOwners} onOpen={go} onDropTo={drop} />
        </div>
        <div
          className={`bb-explorer__main${rootDrop.over ? " is-over" : ""}`}
          aria-busy={loading}
          onContextMenu={(event) => onContext(event, emptyMenu)}
          {...rootDrop.props}
        >
          {empty ? (
            <EmptyState
              icon={readOnly ? Lock : FolderUp}
              title={here ? `${here.name} is empty` : readOnly ? "Nothing here" : "Nothing in your explorer yet"}
              action={
                readOnly ? undefined : (
                  <Button icon={FolderPlus} onClick={() => setDialog({ type: "new" })}>
                    New folder
                  </Button>
                )
              }
            >
              {readOnly ? "This folder holds no documents you can see." : "Make a folder, then drag documents into it. Nothing is copied: a folder only files documents for you."}
            </EmptyState>
          ) : (
            <ul className={`bb-xlist${density === "icons" ? " is-icons" : ""}`}>
              {subfolders.map((f) => (
                <FolderEntry key={f.id} folder={f} canEdit={!readOnly} menu={folderMenu(f)} onContext={onContext} onOpen={() => go(owner, f.id)} onDropTo={(payload) => drop(f.id, payload)} />
              ))}
              {view.files.map((file) => (
                <FileEntry
                  key={`${file.kind}:${file.id}`}
                  file={file}
                  canEdit={!readOnly}
                  menu={
                    file.locked || !file.item
                      ? []
                      : [
                          { id: "open", label: "Open", icon: Eye, onSelect: () => openFile(file.item) },
                          ...(readOnly
                            ? []
                            : ([
                                { id: "move", label: "Move to...", icon: FolderInput, onSelect: () => setDialog({ type: "move-file", items: [{ kind: file.kind, id: file.id }], title: file.item?.title ?? "document" }) },
                                ...(view.folderId ? [{ id: "out", label: "Take out of this folder", icon: FolderUp, onSelect: () => void place([{ kind: file.kind, id: file.id }], null, "Moved to the top level") }] : []),
                              ] as MenuEntry[])),
                        ]
                  }
                  onContext={onContext}
                  onOpen={() => openFile(file.item)}
                />
              ))}
            </ul>
          )}
          {view.total > view.files.length ? <p className="bb-muted type-meta m-0 px-3 pb-3">Showing the first {view.files.length} of {view.total} documents. Move some into folders to see the rest.</p> : null}
        </div>
      </div>

      <ContextMenu point={context} onClose={() => setContext(null)} />

      {dialog?.type === "new" ? (
        <FolderNameDialog
          parentName={here?.name ?? "My documents"}
          onClose={() => setDialog(null)}
          onSave={async (name) => {
            const created = await api.documents.createExplorerFolder({ name, parentId: view.folderId });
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
            await api.documents.updateExplorerFolder(dialog.folder.id, { name });
            refresh();
          }}
        />
      ) : null}
      {dialog?.type === "delete" ? (
        <DeleteFolderDialog
          folder={dialog.folder}
          below={removedBelow(dialog.folder)}
          onClose={() => setDialog(null)}
          onDelete={async () => {
            const gone = await api.documents.deleteExplorerFolder(dialog.folder.id);
            // Deleting the folder you are in goes up a level.
            if (folderAndBelow(view.folders, dialog.folder.id).has(view.folderId ?? "")) update({ folder: dialog.folder.parentId });
            refresh();
            toast({ title: `Folder "${dialog.folder.name}" deleted`, description: gone.documents ? `${gone.documents} ${gone.documents === 1 ? "document is" : "documents are"} back at the top level.` : undefined });
          }}
        />
      ) : null}
      {dialog?.type === "move" ? (
        <MoveDialog
          title={`Move "${dialog.folder.name}" to`}
          folders={view.folders}
          disabledIds={folderAndBelow(view.folders, dialog.folder.id)}
          currentId={dialog.folder.parentId}
          onClose={() => setDialog(null)}
          onPick={async (parentId) => {
            await api.documents.updateExplorerFolder(dialog.folder.id, { parentId });
            refresh();
            toast({ title: "Folder moved" });
          }}
        />
      ) : null}
      {dialog?.type === "move-file" ? (
        <MoveDialog
          title={`Move "${dialog.title}" to`}
          folders={view.folders}
          currentId={view.folderId}
          onClose={() => setDialog(null)}
          onPick={async (folderId) => {
            await api.documents.placeInExplorer({ items: dialog.items, folderId });
            refresh();
            toast({ title: folderId ? "Moved into the folder" : "Moved to the top level" });
          }}
        />
      ) : null}
      {dialog?.type === "share" ? (
        <ShareDialog
          shares={dialog.shares}
          level={viewer.level}
          onClose={() => setDialog(null)}
          onSaved={(next) => toast({ title: next.shares.length ? `Shared with ${next.shares.length} ${next.shares.length === 1 ? "person" : "people"}` : "Not shared with anyone" })}
        />
      ) : null}
    </div>
  );
}
