"use client";

import { useCallback, useState, type DragEvent } from "react";
import type { ExplorerFolder, HubItemRef } from "@big-brain/types";
import { useStoredValue } from "@/shell/storage";

/** The Documents page shows the table or the explorer; the choice is kept in this browser. */
export type DocumentsLayout = "table" | "explorer";

const LAYOUT_KEY = "bb.documents.layout";
const parseLayout = (raw: string | null): DocumentsLayout => (raw === "explorer" ? "explorer" : "table");

type UpdateParams = (patch: Record<string, string | null>) => void;

/**
 * Which layout to show. A link to somebody's explorer (`?explorer=`) or to a folder (`?folder=`) always opens the
 * explorer. Going back to the table clears those, so the table's own address stays clean.
 */
export function useDocumentsLayout(params: URLSearchParams, update: UpdateParams): [DocumentsLayout, (next: DocumentsLayout) => void] {
  const [stored, setStored] = useStoredValue<DocumentsLayout>(LAYOUT_KEY, parseLayout, "table");
  const linked = params.get("explorer") !== null || params.get("folder") !== null;
  const set = useCallback(
    (next: DocumentsLayout) => {
      setStored(next);
      if (next === "table") update({ explorer: null, folder: null });
    },
    [setStored, update],
  );
  return [linked ? "explorer" : stored, set];
}

/** The icon-size preference inside the explorer. */
export type ExplorerDensity = "list" | "icons";
export function useExplorerDensity(): [ExplorerDensity, (next: ExplorerDensity) => void] {
  return useStoredValue<ExplorerDensity>("bb.documents.explorer.density", (raw) => (raw === "icons" ? "icons" : "list"), "list");
}

/** The folders from the top down to `folderId`: the breadcrumb trail. */
export function folderTrail(folders: readonly ExplorerFolder[], folderId: string | null): ExplorerFolder[] {
  const out: ExplorerFolder[] = [];
  for (let at = folderId; at; ) {
    const folder = folders.find((f) => f.id === at);
    if (!folder || out.length > 16) break;
    out.unshift(folder);
    at = folder.parentId;
  }
  return out;
}

/** A folder and every folder inside it. */
export function folderAndBelow(folders: readonly ExplorerFolder[], id: string): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of folders) {
      if (f.parentId && out.has(f.parentId) && !out.has(f.id)) {
        out.add(f.id);
        grew = true;
      }
    }
  }
  return out;
}

// ---------- Dragging documents and folders onto folders ----------

const DRAG_TYPE = "application/x-bb-explorer";

/** What is being dragged: files (Documents: Hub items; a project's Files tab: its files and documents) or one folder. */
export type DragPayload<R = HubItemRef> = { kind: "files"; items: R[] } | { kind: "folder"; id: string };

export function startDrag<R>(event: DragEvent, payload: DragPayload<R>): void {
  event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(payload));
  event.dataTransfer.setData("text/plain", payload.kind === "folder" ? "Folder" : "Documents");
  event.dataTransfer.effectAllowed = "move";
}

function readDrag<R>(event: DragEvent): DragPayload<R> | null {
  try {
    const raw = event.dataTransfer.getData(DRAG_TYPE);
    return raw ? (JSON.parse(raw) as DragPayload<R>) : null;
  } catch {
    return null;
  }
}

/** Props that make an element accept dragged documents and folders, and whether one is over it now. */
export function useDropTarget<R = HubItemRef>(enabled: boolean, onDrop: (payload: DragPayload<R>) => void) {
  const [over, setOver] = useState(false);
  if (!enabled) return { over: false, props: {} };
  return {
    over,
    props: {
      onDragOver: (event: DragEvent) => {
        if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        // Only the innermost target lights up; the areas around it stay quiet.
        event.stopPropagation();
        event.dataTransfer.dropEffect = "move";
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (event: DragEvent) => {
        setOver(false);
        const payload = readDrag<R>(event);
        if (!payload) return;
        event.preventDefault();
        event.stopPropagation();
        onDrop(payload);
      },
    },
  };
}
