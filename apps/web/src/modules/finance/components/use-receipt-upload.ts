"use client";

import { useCallback, useMemo, useState } from "react";
import type { FinanceFile } from "@big-brain/types";
import type { FileDropItem } from "@big-brain/ui";

export const RECEIPT_ACCEPT = [".pdf", ".jpg", ".jpeg", ".png", ".heic"];
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

function existingItem(file: FinanceFile): FileDropItem {
  return { id: "existing", name: file.name, size: file.sizeBytes, type: file.contentType, status: "done" };
}

/**
 * One receipt for a form: the FileDrop row and the receipt to send.
 * A newly picked file is held as is (status "ready") and its bytes upload when the form
 * is submitted, through the API client. A receipt that was already saved keeps its file id.
 */
export function useReceiptUpload(initial: FinanceFile | null = null) {
  const [saved, setSaved] = useState<FinanceFile | null>(initial);
  const [item, setItem] = useState<FileDropItem | null>(() => (initial ? existingItem(initial) : null));

  const onFiles = useCallback((files: File[]) => {
    const file = files[0];
    if (!file) return;
    setItem({ id: `rcpt_${Date.now()}`, name: file.name, size: file.size, type: file.type, status: "ready", file });
  }, []);

  const remove = useCallback(() => setItem(null), []);

  const reset = useCallback((next: FinanceFile | null = null) => {
    setSaved(next);
    setItem(next ? existingItem(next) : null);
  }, []);

  // Stable between renders, so effects that depend on it do not loop.
  const file = useMemo<FinanceFile | null>(() => {
    if (!item) return null;
    if (item.file) return { name: item.name, sizeBytes: item.size, contentType: item.type || "application/octet-stream", file: item.file };
    return item.status === "done" ? saved : null;
  }, [item, saved]);

  return { item, file, uploading: false, onFiles, remove, reset };
}
