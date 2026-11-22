"use client";

import { CircleX, RotateCcw } from "lucide-react";
import type { ExpenseRequest } from "@big-brain/types";
import { EXPENSE_CATEGORY_LABEL, formatShortDate } from "@big-brain/shared";
import { Button, EmptyState, StatusTag } from "@big-brain/ui";
import { requestTargetLabel } from "../lib/finance-view";

/** Status tag, with the paid date or "Waiting for payment" under it. */
export function StatusCell({ r }: { r: ExpenseRequest }) {
  return (
    <span className="flex flex-col items-start gap-1">
      <StatusTag status={r.status} />
      {r.status === "paid" && r.paidAt ? <span className="bb-muted type-meta whitespace-nowrap">{formatShortDate(r.paidAt)}</span> : null}
      {r.status === "approved" ? <span className="bb-muted type-meta whitespace-nowrap">Waiting for payment</span> : null}
    </span>
  );
}

/** "Scriptor · Transportation", or "Other: Office internet bill · Others". */
export function requestMeta(r: ExpenseRequest): string {
  return `${requestTargetLabel(r)} · ${EXPENSE_CATEGORY_LABEL[r.category]}`;
}

export function ErrorBlock({ title = "Could not load requests", message, onRetry }: { title?: string; message: string; onRetry: () => void }) {
  return (
    <EmptyState
      alert
      icon={CircleX}
      title={title}
      className="bb-empty--danger"
      action={
        <Button icon={RotateCcw} onClick={onRetry}>
          Retry
        </Button>
      }
    >
      {message}
    </EmptyState>
  );
}
