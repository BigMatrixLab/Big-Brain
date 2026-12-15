"use client";

import { useMemo, useState } from "react";
import { FolderOpen, Paperclip } from "lucide-react";
import type { CardDetail } from "@big-brain/types";
import { formatShortDate } from "@big-brain/shared";
import { Alert, Button, Checkbox, Modal, Note, SearchField, Skeleton, formatFileSize } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { FileIcon } from "./bits";

/** The API puts up to 20 files on a card at a time. */
const MAX_PICK = 20;

/**
 * "Add from project files": the project's files not on this card yet, to tick and attach. A file can sit on many cards, so
 * attaching one here leaves it on the others.
 */
export function CardFilesPicker({ card, onClose, onAttached }: { card: CardDetail; onClose: () => void; onAttached: (card: CardDetail) => void }) {
  const files = useResource(() => api.projects.files(card.projectId), [card.projectId]);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [attach, { busy, error }] = useAction(() => api.projects.attachFiles(card.id, picked));

  const onCard = useMemo(() => new Set(card.attachments.map((a) => a.projectFileId)), [card.attachments]);
  const q = query.trim().toLowerCase();
  const available = files.status === "ready" ? files.data.filter((f) => !onCard.has(f.id)) : [];
  const shown = q ? available.filter((f) => f.name.toLowerCase().includes(q)) : available;
  const full = picked.length >= MAX_PICK;

  const toggle = (id: string, on: boolean) => setPicked((list) => (on ? (list.includes(id) || list.length >= MAX_PICK ? list : [...list, id]) : list.filter((x) => x !== id)));

  return (
    <Modal
      open
      onClose={busy ? () => undefined : onClose}
      icon={FolderOpen}
      title={`Add files from ${card.ref}'s project`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="solid"
            icon={Paperclip}
            busy={busy}
            busyLabel="Attaching..."
            disabled={picked.length === 0}
            onClick={() =>
              void attach().then((next) => {
                if (next) onAttached(next);
              })
            }
          >
            {picked.length > 1 ? `Attach ${picked.length} files` : "Attach file"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {files.status === "loading" ? (
          <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading the project's files">
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
            <Skeleton className="h-10" />
          </div>
        ) : files.status === "error" ? (
          <Alert tone="danger" title="Could not load the project's files">
            {files.error.message}
          </Alert>
        ) : available.length === 0 ? (
          <Note size="small">{files.data.length === 0 ? "This project has no files yet. Upload them in the project's Files tab, or drop them on this card." : "Every file of the project is on this card already."}</Note>
        ) : (
          <>
            <SearchField label="Search files" placeholder="Search files" value={query} onValueChange={setQuery} />
            {shown.length === 0 ? (
              <Note size="small">No file matches "{query.trim()}".</Note>
            ) : (
              <ul className="m-0 flex max-h-[50vh] list-none flex-col gap-1 overflow-y-auto p-0" aria-label="Project files">
                {shown.map((f) => {
                  const checked = picked.includes(f.id);
                  return (
                    <li key={f.id} className="flex items-center gap-3 rounded-control border border-separator p-2">
                      <FileIcon mimeType={f.mimeType} name={f.name} />
                      <Checkbox
                        className="min-w-0 flex-1"
                        checked={checked}
                        disabled={!checked && full}
                        onCheckedChange={(on) => toggle(f.id, on)}
                        label={
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate font-medium">{f.name}</span>
                            <span className="type-meta truncate text-text-muted">
                              {formatFileSize(f.sizeBytes)} · {f.uploadedBy.name} · {formatShortDate(f.uploadedAt)}
                              {f.cards.length > 0 ? ` · on ${f.cards.map((k) => k.ref).join(", ")}` : ""}
                            </span>
                          </span>
                        }
                      />
                    </li>
                  );
                })}
              </ul>
            )}
            {full ? <Note size="small">You can attach up to {MAX_PICK} files at a time.</Note> : null}
          </>
        )}
        {error ? (
          <Alert tone="danger" title="Could not attach the files">
            {error.message}
          </Alert>
        ) : null}
      </div>
    </Modal>
  );
}
