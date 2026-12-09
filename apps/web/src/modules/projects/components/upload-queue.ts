"use client";

import { useRef, useState } from "react";
import type { FileDropItem, FileDropProps } from "@big-brain/ui";

function message(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

/**
 * The rows under a FileDrop while files upload: each chosen file starts at once, leaves the list when it is in, and
 * stays as a retryable error row when it fails. Real progress is not available through fetch, so a row shows an
 * indeterminate bar while it uploads. `send` uploads one file and records it.
 */
export function useUploadQueue(send: (file: File) => Promise<void>): Pick<FileDropProps, "files" | "onFiles" | "onCancel" | "onRemove" | "onRetry"> {
  const [uploads, setUploads] = useState<FileDropItem[]>([]);
  const sendRef = useRef(send);
  sendRef.current = send;

  const patch = (id: string, change: Partial<FileDropItem> | null) =>
    setUploads((list) => (change === null ? list.filter((u) => u.id !== id) : list.map((u) => (u.id === id ? { ...u, ...change } : u))));

  const start = (item: FileDropItem) => {
    if (!item.file) return;
    sendRef
      .current(item.file)
      .then(() => patch(item.id, null))
      .catch((err: unknown) => patch(item.id, { status: "error", error: message(err, "Upload failed. Check your connection and retry."), retryable: true }));
  };

  return {
    files: uploads,
    onFiles: (files: File[]) => {
      for (const file of files) {
        const item: FileDropItem = { id: `up_${Math.random().toString(36).slice(2, 9)}`, name: file.name, size: file.size, type: file.type, status: "uploading", file };
        setUploads((list) => [...list, item]);
        start(item);
      }
    },
    onCancel: (id: string) => patch(id, null),
    onRemove: (id: string) => patch(id, null),
    onRetry: (id: string) => {
      const item = uploads.find((u) => u.id === id);
      if (!item) return;
      patch(id, { status: "uploading", progress: 0, error: undefined });
      start(item);
    },
  };
}
