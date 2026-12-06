"use client";

import { useState } from "react";
import { Download, FileImage, FileText, History, Lock, Paperclip, X } from "lucide-react";
import { formatDate } from "@big-brain/shared";
import type { FileChange, UploadedDocument, UploadKind } from "@big-brain/types";
import { FileDrop, type FileDropItem, formatFileSize, IconButton, Note, Panel, Select, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { UPLOAD_KINDS, uploadTitle } from "../lib/uploads";

const ACCEPT = [".pdf", ".jpg", ".jpeg", ".png"];
const MAX_SIZE = 10 * 1024 * 1024;

interface Pending extends FileDropItem {
  kind: UploadKind;
}

export interface UploadsPanelProps {
  uploads: UploadedDocument[];
  onUploaded: (upload: UploadedDocument) => void;
  /** The owner hid the change notice on a file. */
  onDismissed?: (uploadId: string) => void;
}

/** "Renamed from "CV" to "CV 2026" and moved from Personal files to Other by Tanvir Hasan on 4 Dec 2026." */
export function changeSentence(changes: FileChange[]): string {
  const parts = changes.map((c) => (c.field === "title" ? `renamed from "${c.from}" to "${c.to}"` : `moved from ${c.from} to ${c.to}`));
  const last = changes[changes.length - 1]!;
  const people = [...new Set(changes.map((c) => c.by.name))].join(" and ");
  const text = parts.join(", then ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} by ${people} on ${formatDate(last.at)}.`;
}

/** A Superadmin renamed or moved this file: what changed, who did it and when, until the owner dismisses it. */
function ChangeNotice({ upload, onDismissed }: { upload: UploadedDocument; onDismissed?: (id: string) => void }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  if (!upload.changes?.length) return null;
  const dismiss = async () => {
    setBusy(true);
    try {
      await api.documents.dismissFileChanges(upload.id);
      onDismissed?.(upload.id);
    } catch (error) {
      toast({ tone: "danger", title: "Could not hide the notice", description: error instanceof Error ? error.message : undefined });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex items-start gap-2">
      <Note tone="attention" icon={History} className="min-w-0 flex-1" role="status">
        {changeSentence(upload.changes)}
      </Note>
      <IconButton label={`Hide the notice about ${upload.title}`} tooltip="Got it" icon={X} size="sm" disabled={busy} onClick={() => void dismiss()} />
    </div>
  );
}

function UploadRow({ upload, onDismissed }: { upload: UploadedDocument; onDismissed?: (id: string) => void }) {
  const Icon = upload.mimeType.startsWith("image/") ? FileImage : FileText;
  const { download: save, downloading } = useDownloadFile();
  const download = () => void save(upload.id, upload.fileName, () => api.documents.uploadFileUrl(upload.id, { download: true }));
  return (
    <li className="flex min-w-0 flex-col gap-2 border-t border-separator py-2.5 first:border-t-0">
      <span className="flex min-w-0 items-center gap-3">
      <span className="bb-icon-tile" aria-hidden>
        <Icon className="bb-ico" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <button type="button" className="type-ui bb-link truncate rounded-control text-left" onClick={download}>
          {upload.title}
        </button>
        <span className="bb-muted truncate type-meta">
          {upload.fileName} · {formatFileSize(upload.size)}
        </span>
        <span className="bb-muted type-meta">Added {formatDate(upload.uploadedAt)}</span>
      </span>
      <IconButton label={`Download ${upload.fileName}`} tooltip="Download" icon={Download} size="sm" disabled={downloading === upload.id} onClick={download} />
      </span>
      <ChangeNotice upload={upload} onDismissed={onDismissed} />
    </li>
  );
}

/** My uploads: what I added to my folder, and a drop zone with progress for new files. */
export function UploadsPanel({ uploads, onUploaded, onDismissed }: UploadsPanelProps) {
  const { toast } = useToast();
  const [kind, setKind] = useState<UploadKind>("cv");
  const [pending, setPending] = useState<Pending[]>([]);

  const update = (id: string, patch: Partial<Pending>) => setPending((rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const drop = (id: string) => setPending((rows) => rows.filter((r) => r.id !== id));

  const finish = async (row: Pending) => {
    try {
      const saved = await api.documents.upload({
        title: uploadTitle(row.kind, row.name),
        kind: row.kind,
        fileName: row.name,
        size: row.size,
        mimeType: row.type ?? "application/octet-stream",
        ...(row.file ? { file: row.file } : {}),
      });
      drop(row.id);
      onUploaded(saved);
      toast({ title: `${saved.title} added`, description: "Only you, Admins and Superadmins can see it." });
    } catch (error) {
      update(row.id, {
        status: "error",
        progress: undefined,
        retryable: true,
        error: error instanceof Error ? `${error.message}` : "The upload failed. Try again.",
      });
    }
  };

  // The file's bytes go to a signed URL through the client. fetch gives no progress, so the bar is indeterminate.
  const start = (row: Pending) => {
    update(row.id, { status: "uploading", progress: undefined, error: undefined });
    void finish(row);
  };

  const onFiles = (files: File[]) => {
    const rows: Pending[] = files.map((file, i) => ({
      id: `pending-${Date.now().toString(36)}-${i}`,
      name: file.name,
      size: file.size,
      type: file.type,
      status: "uploading",
      file,
      kind,
    }));
    setPending((current) => [...current, ...rows]);
    rows.forEach(start);
  };

  return (
    <Panel
      title="Your files"
      icon={Paperclip}
      meta={
        <span className="inline-flex items-center gap-1">
          <Lock className="bb-ico" aria-hidden />
          Private
        </span>
      }
      className="h-fit"
    >
      <div className="flex flex-col gap-4">
        <Note size="ui">Add your CV, ID scan or signed contracts. Only you, Admins and Superadmins can see them.</Note>
        <Select
          label="What are you adding?"
          value={kind}
          onChange={(event) => setKind(event.target.value as UploadKind)}
          options={UPLOAD_KINDS.map((k) => ({ value: k.value, label: k.label }))}
        />
        <FileDrop
          title="Drop a file here"
          accept={ACCEPT}
          acceptLabel="PDF, JPG or PNG"
          maxSize={MAX_SIZE}
          multiple
          browseLabel="Browse files"
          photo
          files={pending}
          onFiles={onFiles}
          onCancel={drop}
          onRemove={drop}
          onRetry={(id) => {
            const row = pending.find((r) => r.id === id);
            if (row) start(row);
          }}
        />
        {uploads.length === 0 ? (
          <Note>No files yet.</Note>
        ) : (
          <ul className="m-0 list-none p-0" aria-label="Files you added">
            {uploads.map((upload) => (
              <UploadRow key={upload.id} upload={upload} onDismissed={onDismissed} />
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
