"use client";

import { Paperclip } from "lucide-react";
import type { FinanceTransaction } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { useOpenFile } from "@/shared/files/use-open-file";

/** The receipt chip on a fund sheet row. Opens the file in a new tab when it has stored bytes. */
export function ReceiptLink({ transaction }: { transaction: FinanceTransaction }) {
  const { open, opening } = useOpenFile();
  const receipt = transaction.receipt;
  if (!receipt) return null;
  const fileId = receipt.fileId;
  const shown = receipt.name.length > 22 ? `${receipt.name.slice(0, 20)}...` : receipt.name;
  if (!fileId) {
    return (
      <span className="inline-flex items-center gap-1">
        <Paperclip className="bb-ico" aria-hidden />
        <span className="bb-sr">Receipt </span>
        {shown}
      </span>
    );
  }
  return (
    <button
      type="button"
      className="bb-link inline-flex items-center gap-1 rounded-control"
      disabled={opening === transaction.id}
      aria-label={`Open receipt ${receipt.name}`}
      onClick={() => void open(transaction.id, receipt.name, () => api.files.url(fileId))}
    >
      <Paperclip className="bb-ico" aria-hidden />
      {shown}
    </button>
  );
}
