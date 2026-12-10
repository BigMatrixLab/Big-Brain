"use client";

import { useState } from "react";
import { Folder, FolderInput, FolderPlus, Pencil, Share2, Trash2 } from "lucide-react";
import type { ExplorerFolder, ExplorerShares } from "@big-brain/types";
import { Alert, Button, Modal, Note, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { PeoplePicker } from "@/modules/meetings/components/people-picker";

/** Name a new folder, or rename one. */
export function FolderNameDialog({
  folder,
  parentName,
  onClose,
  onSave,
}: {
  /** The folder being renamed; omit to create one. */
  folder?: ExplorerFolder;
  /** Where a new folder goes, for the hint. */
  parentName?: string;
  onClose: () => void;
  onSave: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(folder?.name ?? "");
  const [save, { busy, error }] = useAction(async (value: string) => {
    await onSave(value);
    return true as const;
  });
  const [touched, setTouched] = useState(false);
  const problem = !name.trim() ? "Name the folder." : undefined;
  const submit = async () => {
    if (problem) return setTouched(true);
    if (await save(name.trim())) onClose();
  };
  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      icon={folder ? Pencil : FolderPlus}
      title={folder ? "Rename folder" : "New folder"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="solid" busy={busy} busyLabel="Saving..." onClick={() => void submit()}>
            {folder ? "Rename" : "Create folder"}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <TextField
          label="Folder name"
          value={name}
          onValueChange={setName}
          maxLength={80}
          error={touched ? problem : undefined}
          hint={folder ? undefined : `It will be inside ${parentName ?? "My documents"}.`}
          data-autofocus
        />
        {error ? (
          <Alert tone="danger" title="Could not save the folder">
            {error.message}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}

/** Confirm deleting a folder. Documents are never deleted: they go back to the top level. */
export function DeleteFolderDialog({ folder, below, onClose, onDelete }: { folder: ExplorerFolder; below: { folders: number; documents: number }; onClose: () => void; onDelete: () => Promise<void> }) {
  const [run, { busy, error }] = useAction(async () => {
    await onDelete();
    return true as const;
  });
  const inside = below.folders > 1 ? ` and the ${below.folders - 1} ${below.folders === 2 ? "folder" : "folders"} inside it` : "";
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
          <Button variant="danger" icon={Trash2} busy={busy} busyLabel="Deleting..." onClick={() => void run().then((ok) => ok && onClose())}>
            Delete folder
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="m-0">
          This removes the folder{inside}.{" "}
          {below.documents > 0
            ? `No document is deleted: the ${below.documents} ${below.documents === 1 ? "document" : "documents"} in ${below.folders > 1 ? "them" : "it"} go back to the top level of your explorer.`
            : "It holds no documents."}
        </p>
        {error ? (
          <Alert tone="danger" title="Could not delete the folder">
            {error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}

/** Choose a folder to move a document or folder into (or the top level). */
export function MoveDialog({
  title,
  folders,
  disabledIds,
  currentId,
  rootLabel = "My documents (top level)",
  onClose,
  onPick,
}: {
  title: string;
  folders: ExplorerFolder[];
  /** The top level's row. */
  rootLabel?: string;
  /** Folders that cannot be picked (a folder and what is inside it, when moving a folder). */
  disabledIds?: Set<string>;
  /** Where it is now. */
  currentId: string | null;
  onClose: () => void;
  onPick: (folderId: string | null) => Promise<void>;
}) {
  const [pick, { busy, error }] = useAction(async (folderId: string | null) => {
    await onPick(folderId);
    return true as const;
  });
  const rows: { id: string | null; name: string; depth: number }[] = [{ id: null, name: rootLabel, depth: 0 }];
  const walk = (parentId: string | null, depth: number) => {
    for (const f of folders.filter((x) => x.parentId === parentId)) {
      rows.push({ id: f.id, name: f.name, depth });
      walk(f.id, depth + 1);
    }
  };
  walk(null, 1);
  return (
    <Modal open onClose={busy ? () => undefined : onClose} icon={FolderInput} title={title} footer={<Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>}>
      <div className="flex flex-col gap-3">
        <ul className="bb-xmove m-0 list-none p-0" aria-label="Folders">
          {rows.map((row) => {
            const disabled = (row.id !== null && disabledIds?.has(row.id)) || row.id === currentId;
            return (
              <li key={row.id ?? "top"}>
                <button
                  type="button"
                  className="bb-xmove__btn"
                  style={{ paddingLeft: 10 + row.depth * 18 }}
                  disabled={disabled || busy}
                  onClick={() => void pick(row.id).then((ok) => ok && onClose())}
                >
                  <Folder className="bb-ico" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-left">{row.name}</span>
                  {row.id === currentId ? <span className="bb-muted type-meta">Here now</span> : null}
                </button>
              </li>
            );
          })}
        </ul>
        {error ? (
          <Alert tone="danger" title="Could not move it">
            {error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}

/** Choose who can look through your explorer (read-only). */
export function ShareDialog({ shares, level, onClose, onSaved }: { shares: ExplorerShares; level: "member" | "admin" | "superadmin"; onClose: () => void; onSaved: (next: ExplorerShares) => void }) {
  const [ids, setIds] = useState(() => shares.shares.map((s) => s.person.id));
  const [save, { busy, error }] = useAction((userIds: string[]) => api.documents.setExplorerShares(userIds));
  const who = level === "member" ? "anyone" : level === "admin" ? "Admins and Superadmins" : "Superadmins";
  const submit = async () => {
    const next = await save(ids);
    if (next) {
      onSaved(next);
      onClose();
    }
  };
  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      icon={Share2}
      title="Share your explorer"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="solid" busy={busy} busyLabel="Saving..." onClick={() => void submit()}>
            Save sharing
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="m-0">
          People you add can look through your folders. They cannot change them, and they open only the documents they could open themselves: the rest show as locked.
        </p>
        <PeoplePicker
          label="Shared with"
          candidates={shares.candidates}
          value={ids}
          onChange={setIds}
          emptyHint="Nobody yet. Your explorer is private."
        />
        <Note>You can share with {who}. Someone at a lower level cannot see an explorer, because they could not open most of what is in it.</Note>
        {error ? (
          <Alert tone="danger" title="Could not save sharing">
            {error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
