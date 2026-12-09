"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";
import { Button, Note, Skeleton } from "@big-brain/ui";
import { useResource } from "@/shared/data/use-resource";
import { canPreview, previewKind } from "./preview-kinds";

// pdf.js is large: it loads only when a PDF is opened, and only in the browser (static export).
const PdfViewer = dynamic(() => import("./pdf-viewer"), {
  ssr: false,
  loading: () => <Skeleton shape="block" height={420} />,
});

export interface FilePreviewProps {
  name: string;
  mimeType: string;
  sizeBytes: number;
  /** Returns the short-lived signed link for the file. Called once per file (and again on Retry). */
  getUrl: () => Promise<string>;
}

/**
 * PDFs and images shown in place. The bytes are fetched once through the signed link and shown from a local
 * object URL, so the preview never depends on the file server's own page. Other types, and files over the
 * preview limit, are download only. Used by the Document Hub sheet and the chat file drawer.
 * Give it a `key` that changes with the file, so a new file starts a new load.
 */
export function FilePreview({ name, mimeType, sizeBytes, getUrl }: FilePreviewProps) {
  const kind = previewKind(mimeType, name);
  const previewable = canPreview(kind, sizeBytes);
  const blob = useResource(async () => {
    if (!previewable) return null;
    const response = await fetch(await getUrl());
    if (!response.ok) throw new Error("The file is not in storage yet.");
    const data = await response.blob();
    return URL.createObjectURL(new Blob([data], { type: kind === "pdf" ? "application/pdf" : mimeType }));
  }, [name, mimeType, previewable]);
  useEffect(() => () => {
    if (blob.status === "ready" && blob.data) URL.revokeObjectURL(blob.data);
  }, [blob.status, blob.data]);

  if (!previewable) return <Note>No preview for this kind of file. Use Open or Download below.</Note>;
  if (blob.status === "loading") return <Skeleton shape="block" height={kind === "pdf" ? 420 : 240} />;
  if (blob.status === "error" || !blob.data) {
    return (
      <div className="flex flex-col items-start gap-2">
        <Note tone="attention">Preview not available: {blob.status === "error" ? blob.error.message : "no file"} Use Open or Download below.</Note>
        <Button variant="secondary" size="sm" onClick={blob.reload}>
          Retry preview
        </Button>
      </div>
    );
  }
  return (
    <section aria-label={`Preview of ${name}`} className="bb-hubpreview">
      {kind === "image" ? (
        <img src={blob.data} alt={`Preview of ${name}`} className="block max-h-[480px] w-full object-contain" />
      ) : (
        <PdfViewer url={blob.data} name={name} />
      )}
    </section>
  );
}
