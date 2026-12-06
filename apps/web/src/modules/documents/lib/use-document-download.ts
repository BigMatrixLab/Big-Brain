"use client";

import { useCallback, useState } from "react";
import type { DocumentRecord } from "@big-brain/types";
import { useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { renderDataFor } from "./documents";
import { downloadDocumentPdf } from "./download-pdf";

/**
 * Downloads an issued document as a PDF file. Takes the record, or its id when only the id is at
 * hand (the record is then fetched, which the API audits for someone else's document).
 */
export function useDocumentDownload() {
  const { toast } = useToast();
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const download = useCallback(
    async (recordOrId: DocumentRecord | string) => {
      const id = typeof recordOrId === "string" ? recordOrId : recordOrId.id;
      setDownloadingId(id);
      try {
        const record = typeof recordOrId === "string" ? await api.documents.get(recordOrId) : recordOrId;
        const data = renderDataFor(record);
        if (!data) throw new Error("Choose Company or Lab for this draft first.");
        await downloadDocumentPdf(data, record.title);
      } catch (err) {
        toast({
          tone: "danger",
          title: "Could not download the PDF",
          description: err instanceof Error && err.message ? err.message : "Check your connection and try again.",
        });
      } finally {
        setDownloadingId(null);
      }
    },
    [toast],
  );

  return { download, downloadingId };
}
