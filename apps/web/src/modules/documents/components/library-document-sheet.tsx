"use client";

import { useState } from "react";
import { Archive, Download, FileText, History, Lock, Pencil, RotateCcw, Upload } from "lucide-react";
import { formatDateTime, formatDayKey } from "@big-brain/shared";
import type { LibraryCategory, LibraryDocument, LibraryVersion } from "@big-brain/types";
import { Alert, Button, Chip, formatFileSize, IconButton, LoadingRegion, Skeleton, SkeletonText, StatusTag, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { useOpenFile } from "@/shared/files/use-open-file";
import { Sheet } from "@/shell/sheet";
import { PageError } from "@/shell/states";
import { entityScopeLabel, historyText } from "../lib/library";
import { ExpiryTag } from "./library-expiry";
import { LibraryEditModal } from "./library-edit-modal";
import { LibraryVersionModal } from "./library-version-modal";

export interface LibraryDocumentSheetProps {
  /** The document to show; the sheet is closed while null. */
  documentId: string | null;
  /** Title while loading, from the row that opened it. */
  title?: string;
  /** Admins and Superadmins: Edit, Upload new version, Archive and Restore. The API checks it again. */
  canManage: boolean;
  categories: LibraryCategory[];
  onClose: () => void;
  /** Called after any change, so the list can refresh. */
  onChanged: (doc: LibraryDocument) => void;
}

/**
 * One library document in a side sheet: details, versions, history, and (for managers) the actions.
 * The Edit and Upload dialogs sit beside the sheet, not inside it, so the sheet's Escape and Tab handling
 * never touches them.
 */
export function LibraryDocumentSheet({ documentId, title, canManage, categories, onClose, onChanged }: LibraryDocumentSheetProps) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const doc = useResource<LibraryDocument | null>(() => (documentId ? api.library.get(documentId) : Promise.resolve(null)), [documentId]);
  const [archive, archiving] = useAction((id: string) => api.library.archive(id));
  const [restore, restoring] = useAction((id: string) => api.library.restore(id));

  const apply = (updated: LibraryDocument) => {
    doc.setData(updated);
    onChanged(updated);
  };

  const doArchive = async (record: LibraryDocument) => {
    const updated = await archive(record.id);
    if (!updated) return;
    apply(updated);
    toast({
      title: "Document archived",
      description: updated.title,
      onUndo: () => {
        void api.library
          .restore(record.id)
          .then(apply)
          .catch((error: unknown) =>
            toast({ tone: "danger", title: "Could not undo", description: error instanceof Error ? error.message : undefined }),
          );
      },
    });
  };

  const doRestore = async (record: LibraryDocument) => {
    const updated = await restore(record.id);
    if (!updated) return;
    apply(updated);
    toast({ title: "Document restored", description: updated.title });
  };

  const record = doc.status === "ready" ? doc.data : null;
  return (
    <>
      <Sheet open={documentId !== null} onClose={onClose} title={title ?? doc.data?.title ?? "Document"} className="bb-cardsheet bb-docsheet">
        {doc.status === "loading" ? (
          <LoadingRegion label="Loading document" className="flex flex-col gap-4 p-4">
            <SkeletonText lines={["60%", "40%"]} />
            <Skeleton shape="block" height={220} />
          </LoadingRegion>
        ) : doc.status === "error" ? (
          <PageError error={doc.error} onRetry={doc.reload} title="Could not open this document" />
        ) : record ? (
          <SheetBody
            record={record}
            canManage={canManage}
            actionError={(archiving.error ?? restoring.error)?.message}
            archiving={archiving.busy}
            restoring={restoring.busy}
            onEdit={() => setEditing(true)}
            onUpload={() => setUploading(true)}
            onArchive={() => void doArchive(record)}
            onRestore={() => void doRestore(record)}
          />
        ) : null}
      </Sheet>
      {editing && record ? (
        <LibraryEditModal
          doc={record}
          categories={categories}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            apply(saved);
          }}
        />
      ) : null}
      {uploading && record ? (
        <LibraryVersionModal
          doc={record}
          onClose={() => setUploading(false)}
          onAdded={(saved) => {
            setUploading(false);
            apply(saved);
          }}
        />
      ) : null}
    </>
  );
}

function Meta({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="bb-label m-0">{label}</dt>
      <dd className="m-0 min-w-0 type-ui">{children}</dd>
    </div>
  );
}

const NONE = <span className="bb-muted">None</span>;

function VersionRow({ doc, version }: { doc: LibraryDocument; version: LibraryVersion }) {
  const { open, download, opening } = useOpenFile();
  const getUrl = () => api.library.fileUrl(doc.id, version.id);
  const current = version.id === doc.current?.id;
  return (
    <li className="bb-docsheet__version flex min-w-0 items-start gap-3 border-t border-separator py-2.5 first:border-t-0">
      <span className="bb-icon-tile" aria-hidden>
        <FileText className="bb-ico" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex flex-wrap items-center gap-2">
          <span className="type-ui font-medium">Version {version.version}</span>
          {current ? (
            <StatusTag status="done" onPanel>
              Current
            </StatusTag>
          ) : null}
        </span>
        <button
          type="button"
          className="type-ui bb-link min-h-6 truncate rounded-control text-left pointer-coarse:min-h-11"
          aria-label={`Open ${version.fileName}, version ${version.version}`}
          disabled={opening === version.id}
          onClick={() => void open(version.id, version.fileName, getUrl)}
        >
          {version.fileName}
        </button>
        <span className="bb-muted type-meta">
          {formatFileSize(version.size)} · {version.uploadedBy.name} · {formatDateTime(version.uploadedAt)}
        </span>
        {version.note ? <span className="type-meta">{version.note}</span> : null}
      </span>
      <IconButton
        label={`Download ${version.fileName}, version ${version.version}`}
        tooltip="Download"
        icon={Download}
        size="sm"
        disabled={opening === version.id}
        onClick={() => void download(version.id, version.fileName, getUrl)}
      />
    </li>
  );
}

interface SheetBodyProps {
  record: LibraryDocument;
  canManage: boolean;
  actionError?: string;
  archiving: boolean;
  restoring: boolean;
  onEdit: () => void;
  onUpload: () => void;
  onArchive: () => void;
  onRestore: () => void;
}

function SheetBody({ record, canManage, actionError, archiving, restoring, onEdit, onUpload, onArchive, onRestore }: SheetBodyProps) {
  const archived = record.archivedAt !== null;

  return (
    <div className="flex flex-col gap-5 p-4">
      <div>
        <h3 className="bb-section m-0">{record.title}</h3>
        <p className="bb-muted m-0 type-meta">{record.category.name}</p>
      </div>

      {archived ? (
        <Alert tone="info" icon={Archive} title={`Archived on ${formatDateTime(record.archivedAt as string)}`}>
          {record.archivedBy ? `By ${record.archivedBy.name}. ` : ""}Archived documents stay on record and can be restored.
        </Alert>
      ) : null}
      {actionError ? (
        <Alert tone="danger" title="That did not work" urgent>
          {actionError}
        </Alert>
      ) : null}

      {canManage ? (
        <div className="flex flex-wrap gap-2">
          {archived ? (
            <Button icon={RotateCcw} busy={restoring} busyLabel="Restoring..." onClick={onRestore}>
              Restore document
            </Button>
          ) : (
            <>
              <Button variant="secondary" icon={Pencil} onClick={onEdit}>
                Edit details
              </Button>
              <Button variant="secondary" icon={Upload} onClick={onUpload}>
                Upload new version
              </Button>
              <Button variant="secondary" icon={Archive} busy={archiving} busyLabel="Archiving..." onClick={onArchive}>
                Archive document
              </Button>
            </>
          )}
        </div>
      ) : null}

      <dl className="bb-docsheet__facts m-0 grid grid-cols-2 gap-x-4 gap-y-3">
        <Meta label="Entity">{entityScopeLabel(record.entityScope)}</Meta>
        <Meta label="Counterparty">{record.counterparty ?? NONE}</Meta>
        <Meta label="Project">{record.project?.name ?? NONE}</Meta>
        <Meta label="Funding call">{record.opportunity?.title ?? NONE}</Meta>
        <Meta label="Signed on">{record.signedOn ? formatDayKey(record.signedOn) : NONE}</Meta>
        <Meta label="Expires on">
          <span className="flex flex-col items-start gap-1">
            {record.expiresOn ? formatDayKey(record.expiresOn) : null}
            <ExpiryTag doc={record} onPanel />
          </span>
        </Meta>
        <Meta label="Access">
          {record.confidential ? (
            <span className="inline-flex items-center gap-1.5">
              <Lock className="bb-ico text-text-muted" aria-hidden />
              Confidential
            </span>
          ) : (
            "Visible to project members"
          )}
        </Meta>
        <Meta label="Added by">
          {record.createdBy.name}
          <span className="bb-muted type-meta block">{formatDateTime(record.createdAt)}</span>
        </Meta>
        {record.tags.length > 0 ? (
          <div className="col-span-2 flex min-w-0 flex-col gap-1">
            <dt className="bb-label m-0">Tags</dt>
            <dd className="m-0 flex flex-wrap gap-1.5">
              {record.tags.map((tag) => (
                <Chip key={tag} label={tag} />
              ))}
            </dd>
          </div>
        ) : null}
        {record.notes ? (
          <div className="col-span-2 flex min-w-0 flex-col gap-0.5">
            <dt className="bb-label m-0">Notes</dt>
            <dd className="m-0 whitespace-pre-wrap type-ui">{record.notes}</dd>
          </div>
        ) : null}
      </dl>

      <section aria-label="Versions" className="bb-docsheet__section flex flex-col gap-1 border-t border-separator pt-4">
        <h4 className="bb-label m-0">Versions ({record.versions.length})</h4>
        {record.versions.length === 0 ? (
          <p className="bb-muted m-0 type-meta">No file is stored yet.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {record.versions.map((version) => (
              <VersionRow key={version.id} doc={record} version={version} />
            ))}
          </ul>
        )}
      </section>

      <section aria-label="History" className="bb-docsheet__section flex flex-col gap-1 border-t border-separator pt-4">
        <h4 className="bb-label m-0 inline-flex items-center gap-1.5">
          <History className="bb-ico" aria-hidden />
          History
        </h4>
        <ul className="m-0 list-none p-0">
          {record.history.map((entry) => (
            <li key={entry.id} className="flex flex-col border-t border-separator py-2 first:border-t-0">
              <span className="type-ui">{historyText(entry)}</span>
              <span className="bb-muted type-meta">
                {entry.by.name} · {formatDateTime(entry.at)}
              </span>
            </li>
          ))}
        </ul>
      </section>

    </div>
  );
}
