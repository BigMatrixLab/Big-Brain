"use client";

import { Download, FolderKanban, FolderOpen } from "lucide-react";
import { formatDate } from "@big-brain/shared";
import type { HubItem } from "@big-brain/types";
import { formatFileSize, IconButton, Note, Panel } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useDownloadFile } from "@/shared/files/use-download-file";

function Row({ item }: { item: HubItem }) {
  const { download: save, downloading } = useDownloadFile();
  const file = item.file;
  const download = () => file && void save(file.id, file.fileName, () => api.documents.libraryFileUrl(file.id, { download: true }));
  return (
    <li className="flex min-w-0 items-center gap-3 border-t border-separator py-2.5 first:border-t-0">
      <span className="bb-icon-tile" aria-hidden>
        <FolderOpen className="bb-ico" aria-hidden />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        {file ? (
          <button type="button" className="type-ui bb-link truncate rounded-control text-left" onClick={download}>
            {item.title}
          </button>
        ) : (
          <span className="type-ui truncate">{item.title}</span>
        )}
        <span className="bb-muted truncate type-meta">
          {[item.project?.name, item.counterparty, file ? formatFileSize(file.size) : "No file yet", formatDate(item.date)].filter(Boolean).join(" · ")}
        </span>
      </span>
      {file ? <IconButton label={`Download ${file.fileName}`} tooltip="Download" icon={Download} size="sm" disabled={downloading === file.id} onClick={download} /> : null}
    </li>
  );
}

/** Organisation files (MoUs, contracts, funding documents) linked to the projects I belong to. Read only. */
export function ProjectFilesPanel({ items }: { items: HubItem[] }) {
  if (items.length === 0) return null;
  return (
    <Panel title="Your projects' documents" icon={FolderKanban} meta={`${items.length}`}>
      <Note size="ui" className="mb-3">
        Agreements and funding documents for projects you work on. Admins keep them up to date; you can read and download them.
      </Note>
      <ul className="m-0 list-none p-0" aria-label="Your projects' documents">
        {items.map((item) => (
          <Row key={item.id} item={item} />
        ))}
      </ul>
    </Panel>
  );
}
