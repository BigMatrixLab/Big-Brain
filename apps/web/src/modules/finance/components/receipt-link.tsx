"use client";

import { Paperclip } from "lucide-react";
import type { FinanceTransaction } from "@big-brain/types";
import { IconButton } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useOpenFile } from "@/shared/files/use-open-file";

/** The receipt chip on a fund sheet row. Opens the file in a new tab when it has stored bytes. */
export function ReceiptLink({ transaction, compact = false }: { transaction: FinanceTransaction; compact?: boolean }) {
  const { open, opening } = useOpenFile();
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
        label={`Open receipt ${receipt.name}`}
        tooltip={receipt.name}
        disabled={opening === transaction.id}
        onClick={() => void open(transaction.id, receipt.name, () => api.files.url(fileId))}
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
      disabled={opening === transaction.id}
      aria-label={`Open receipt ${receipt.name}`}
      onClick={() => void open(transaction.id, receipt.name, () => api.files.url(fileId))}
    >
      <Paperclip className="bb-ico" aria-hidden />
      {shown}
    </button>
  );
}
