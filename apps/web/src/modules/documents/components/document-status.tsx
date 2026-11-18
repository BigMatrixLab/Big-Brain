import { CircleX } from "lucide-react";
import type { DocumentStatus } from "@big-brain/types";
import { StatusTag } from "@big-brain/ui";

/** Issued, Draft or Revoked: icon and word as well as colour. StatusTag has no Revoked preset yet. */
export function DocumentStatusTag({ status, onPanel, className }: { status: DocumentStatus; onPanel?: boolean; className?: string }) {
  if (status === "revoked") {
    return (
      <StatusTag tone="red" icon={CircleX} onPanel={onPanel} className={className}>
        Revoked
      </StatusTag>
    );
  }
  return <StatusTag status={status} onPanel={onPanel} className={className} />;
}

export const STATUS_OPTIONS: { value: DocumentStatus; label: string }[] = [
  { value: "issued", label: "Issued" },
  { value: "draft", label: "Draft" },
  { value: "revoked", label: "Revoked" },
];
