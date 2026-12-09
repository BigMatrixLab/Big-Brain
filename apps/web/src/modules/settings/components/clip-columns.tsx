"use client";

import { Trash2 } from "lucide-react";
import type { Clip, ClipVisibility } from "@big-brain/types";
import { IconButton, type TableColumn } from "@big-brain/ui";
import { formatDate } from "@big-brain/shared";
import { formatBytes, formatClipDuration } from "@/shared/clips/clip-format";
import { ClipThumb } from "@/shared/clips/clip-thumb";
import { RenameCell, VisibilityCell } from "./clip-cells";

export interface ClipColumnActions {
  busyId: string | null;
  rename: (clip: Clip, title: string) => Promise<boolean>;
  setVisibility: (clip: Clip, visibility: ClipVisibility) => void;
}

/** Poster, title, length, size, visibility and date: shared by My clips and the Superadmin manager (which adds Owner). */
export function clipColumns(actions: ClipColumnActions, owner: boolean): TableColumn<Clip>[] {
  const columns: TableColumn<Clip>[] = [
    { id: "poster", header: "Poster", hideHeader: true, width: "84px", cell: (c) => <ClipThumb clipId={c.id} title={c.title} /> },
    {
      id: "title",
      header: "Title",
      sortValue: (c) => c.title.toLowerCase(),
      cell: (c) => <RenameCell clip={c} onRename={actions.rename} />,
    },
  ];
  if (owner) {
    columns.push({
      id: "owner",
      header: "Owner",
      sortValue: (c) => c.owner?.name.toLowerCase() ?? "",
      cell: (c) =>
        c.system ? <span className="rounded-chip bg-accent-soft px-1.5 text-accent-text">System</span> : <span className="min-w-0 truncate">{c.owner?.name ?? "Unknown"}</span>,
    });
  }
  columns.push(
    { id: "length", header: "Length", numeric: true, sortValue: (c) => c.durationMs, cell: (c) => formatClipDuration(c.durationMs) },
    { id: "size", header: "Size", numeric: true, sortValue: (c) => c.sizeBytes, cell: (c) => formatBytes(c.sizeBytes) },
    {
      id: "visibility",
      header: "Visibility",
      sortValue: (c) => c.visibility,
      cell: (c) => <VisibilityCell clip={c} busy={actions.busyId === c.id} onChange={actions.setVisibility} />,
    },
    { id: "date", header: "Added", sortValue: (c) => Date.parse(c.createdAt), firstSortDirection: "descending", cell: (c) => formatDate(c.createdAt) },
  );
  return columns;
}

export function deleteAction(onDelete: (clip: Clip) => void) {
  return (clip: Clip) => (clip.canManage ? <IconButton icon={Trash2} label={`Delete ${clip.title}`} onClick={() => onDelete(clip)} /> : null);
}
