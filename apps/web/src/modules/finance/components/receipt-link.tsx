"use client";

import { Paperclip } from "lucide-react";
import type { FinanceTransaction } from "@big-brain/types";
import { IconButton } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useDownloadFile } from "@/shared/files/use-download-file";

/** The receipt chip on a fund sheet row. Saves the file to the device when it has stored bytes. */
export function ReceiptLink({ transaction, compact = false }: { transaction: FinanceTransaction; compact?: boolean }) {
  const { download, downloading } = useDownloadFile();
  const receipt = transaction.receipt;
  if (!receipt) return null;
  const fileId = receipt.fileId;
  const shown = receipt.name.length > 22 ? `${receipt.name.slice(0, 20)}...` : receipt.name;
  // Compact (the expense register): the paperclip only, with the file name as its tooltip and name.
  if (compact) {
    if (!fileId) {
      return (
        <span className="inline-flex text-text-muted" title={receipt.name}>
          <Paperclip className="bb-ico" aria-hidden />
          <span className="bb-sr">Receipt {receipt.name}</span>
        </span>
      );
    }
    return (
      <IconButton
        icon={Paperclip}
        size="sm"
        label={`Download receipt ${receipt.name}`}
        tooltip={receipt.name}
        disabled={downloading === transaction.id}
        onClick={() => void download(transaction.id, receipt.name, () => api.files.url(fileId, { download: true }))}
      />
    );
  }
  // One line, cut with an ellipsis: a wrapped file name made register rows three lines tall.
  if (!fileId) {
    return (
      <span className="inline-flex max-w-[11rem] items-center gap-1 whitespace-nowrap" title={receipt.name}>
        <Paperclip className="bb-ico" aria-hidden />
        <span className="bb-sr">Receipt </span>
        {shown}
      </span>
    );
  }
  return (
    <button
      type="button"
      className="bb-link inline-flex max-w-[11rem] items-center gap-1 whitespace-nowrap rounded-control"
      title={receipt.name}
      disabled={downloading === transaction.id}
      aria-label={`Download receipt ${receipt.name}`}
      onClick={() => void download(transaction.id, receipt.name, () => api.files.url(fileId, { download: true }))}
    >
      <Paperclip className="bb-ico" aria-hidden />
      {shown}
    </button>
  );
}
