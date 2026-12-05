import type { LibraryDocumentSummary } from "@big-brain/types";
import { StatusTag } from "@big-brain/ui";
import { expiryInfo } from "../lib/library";

/** Expiry as an icon and a word ("Expired", "Expires in 12 days", "Expires today"). */
export function ExpiryTag({ doc, onPanel }: { doc: Pick<LibraryDocumentSummary, "expiryStatus" | "daysToExpiry">; onPanel?: boolean }) {
  const info = expiryInfo(doc);
  return (
    <StatusTag tone={info.tone} icon={info.icon} onPanel={onPanel}>
      {info.label}
    </StatusTag>
  );
}
