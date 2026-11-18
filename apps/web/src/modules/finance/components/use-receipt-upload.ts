"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FinanceFile } from "@big-brain/types";
import type { FileDropItem } from "@big-brain/ui";

export const RECEIPT_ACCEPT = [".pdf", ".jpg", ".jpeg", ".png", ".heic"];
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

/**
 * One receipt for a form: the FileDrop row and the uploaded file's metadata.
 * The mock has no storage, so the upload is simulated with progress; with the
 * real API this asks for a signed R2 URL through the client and uploads to it.
 */
export function useReceiptUpload(initial: FinanceFile | null = null) {
  const [item, setItem] = useState<FileDropItem | null>(() =>
    initial ? { id: "existing", name: initial.name, size: initial.sizeBytes, type: initial.contentType, status: "done" } : null,
  );
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);

  const start = useCallback((file: File) => {
    stop();
    const id = `rcpt_${Date.now()}`;
    setItem({ id, name: file.name, size: file.size, type: file.type, status: "uploading", progress: 0, file });
    timer.current = setInterval(() => {
      setItem((current) => {
        if (!current || current.id !== id || current.status !== "uploading") return current;
        const progress = Math.min(100, (current.progress ?? 0) + 34);
        if (progress >= 100) {
          stop();
          return { ...current, status: "done", progress: 100 };
        }
        return { ...current, progress };
      });
    }, 120);
  }, []);

  const onFiles = useCallback((files: File[]) => {
    const file = files[0];
    if (file) start(file);
  }, [start]);

  const remove = useCallback(() => {
    stop();
    setItem(null);
  }, []);

  const reset = useCallback((next: FinanceFile | null = null) => {
    stop();
    setItem(next ? { id: "existing", name: next.name, size: next.sizeBytes, type: next.contentType, status: "done" } : null);
  }, []);

  // Stable between renders, so effects that depend on it do not loop.
  const file = useMemo<FinanceFile | null>(
    () => (item && item.status === "done" ? { name: item.name, sizeBytes: item.size, contentType: item.type || "application/octet-stream" } : null),
    [item],
  );

  return { item, file, uploading: item?.status === "uploading", onFiles, remove, reset };
}
