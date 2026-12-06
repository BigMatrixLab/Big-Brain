"use client";

import { useRef, useState } from "react";
import { Download, FileText, Paperclip, Undo2, X } from "lucide-react";
import type { FundOpportunityDetail, FundOpportunityFile, FundOpportunityFileKind } from "@big-brain/types";
import { formatDateTime, formatShortDate } from "@big-brain/shared";
import { FileDrop, type FileDropItem, formatFileSize, IconButton, Note, Select, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useDownloadFile } from "@/shared/files/use-download-file";

export const FILE_KIND_LABEL: Record<FundOpportunityFileKind, string> = {
  call: "Call document",
  draft: "Draft",
  submitted: "Submitted application",
  other: "Other",
};
const KINDS = Object.keys(FILE_KIND_LABEL) as FundOpportunityFileKind[];
const MAX_BYTES = 25 * 1024 * 1024;

function message(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

type Upload = FileDropItem & { kind: FundOpportunityFileKind };

/** The call's files: download, remove (with Undo) and add, each tagged as the call, a draft, the submitted application or other. */
export function OpportunityFiles({ detail, onChange }: { detail: FundOpportunityDetail; onChange: (next: FundOpportunityDetail) => void }) {
  const { toast } = useToast();
  const { download, downloading } = useDownloadFile();
  const [kind, setKind] = useState<FundOpportunityFileKind>("call");
  const [uploads, setUploads] = useState<Upload[]>([]);
  // The Remove button is gone once its row is; keep focus (and Escape) inside the sheet.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const cardRef = useRef(detail.id);
  cardRef.current = detail.id;

  const patch = (id: string, change: Partial<Upload> | null) =>
    setUploads((list) => (change === null ? list.filter((u) => u.id !== id) : list.map((u) => (u.id === id ? { ...u, ...change } : u))));

  // The bytes go to storage through a signed link first, then the call records the file.
  const upload = (item: Upload) => {
    if (!item.file) return;
    api.fundTracker
      .addFile(cardRef.current, { kind: item.kind, file: { name: item.name, sizeBytes: item.size, contentType: item.type ?? "", file: item.file } })
      .then((next) => {
        patch(item.id, null);
        onChange(next);
      })
      .catch((err: unknown) => patch(item.id, { status: "error", error: message(err, "Upload failed. Check your connection and retry."), retryable: true }));
  };

  const onFiles = (files: File[]) => {
    for (const file of files) {
      const item: Upload = { id: `up_${Date.now()}_${file.name}`, name: file.name, size: file.size, type: file.type, status: "uploading", file, kind };
      setUploads((list) => [...list, item]);
      upload(item);
    }
  };

  const remove = async (f: FundOpportunityFile) => {
    try {
      onChange(await api.fundTracker.removeFile(detail.id, f.id));
      requestAnimationFrame(() => headingRef.current?.focus());
      toast({
        tone: "info",
        icon: Undo2,
        title: `${f.name} removed`,
        onUndo: () =>
          void api.fundTracker.restoreFile(detail.id, f.id).then(onChange, () => toast({ tone: "danger", title: "Could not bring it back", description: "Reload the page and try again." })),
      });
    } catch (err) {
      toast({ tone: "danger", title: "Not removed", description: message(err, "Try again in a moment.") });
    }
  };

  return (
    <section aria-labelledby="call-files" className="flex flex-col gap-3">
      <h3 id="call-files" ref={headingRef} tabIndex={-1} className="bb-label m-0 flex items-center gap-1.5 outline-none">
        <Paperclip className="bb-ico" aria-hidden />
        {`Files${detail.files.length ? ` (${detail.files.length})` : ""}`}
      </h3>
      {detail.files.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {detail.files.map((f) => (
            <li key={f.id} className="flex items-center gap-3 rounded-control border border-separator p-2">
              <span className="bb-icon-tile shrink-0" aria-hidden>
                <FileText className="bb-ico" aria-hidden />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <button
                  type="button"
                  className="truncate rounded-control text-left text-[14px] font-medium text-accent-text hover:underline"
                  onClick={() => void download(f.id, f.name, () => api.files.url(f.fileId, { download: true }))}
                >
                  {f.name}
                </button>
                <span className="type-meta truncate text-text-muted">
                  {FILE_KIND_LABEL[f.kind]} · {formatFileSize(f.sizeBytes)} · {f.addedBy.name} ·{" "}
                  <time dateTime={f.addedAt} title={formatDateTime(f.addedAt)}>
                    {formatShortDate(f.addedAt)}
                  </time>
                </span>
              </span>
              <IconButton label={`Download ${f.name}`} tooltip="Download" icon={Download} size="sm" disabled={downloading === f.id} onClick={() => void download(f.id, f.name, () => api.files.url(f.fileId, { download: true }))} />
              <IconButton label={`Remove ${f.name}`} tooltip="Remove" icon={X} size="sm" onClick={() => void remove(f)} />
            </li>
          ))}
        </ul>
      ) : (
        <Note size="small">No files yet. Add the call document, drafts and the application you sent.</Note>
      )}
      <Select label="Add as" value={kind} onChange={(e) => setKind(e.target.value as FundOpportunityFileKind)} options={KINDS.map((k) => ({ value: k, label: FILE_KIND_LABEL[k] }))} />
      <FileDrop
        title="Drop files here to attach them"
        multiple
        maxSize={MAX_BYTES}
        files={uploads}
        onFiles={onFiles}
        onCancel={(id) => patch(id, null)}
        onRemove={(id) => patch(id, null)}
        onRetry={(id) => {
          const item = uploads.find((u) => u.id === id);
          if (!item) return;
          patch(id, { status: "uploading", progress: 0, error: undefined });
          upload(item);
        }}
      />
    </section>
  );
}
