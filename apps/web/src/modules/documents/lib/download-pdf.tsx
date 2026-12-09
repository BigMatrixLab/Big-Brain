"use client";

import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { DocumentPage, type DocumentRenderData } from "@big-brain/document-templates";

import { withSignatureUrl } from "./use-signature-url";

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * Renders the document off screen at actual size, turns it into a PDF in the browser and saves it.
 * No print dialog and no new tab: the file lands in the downloads folder (decision 0020).
 */
export async function downloadDocumentPdf(rawData: DocumentRenderData, title: string): Promise<void> {
  // The signature link is resolved before anything is drawn; the PDF export then waits for the image to load.
  const data = await withSignatureUrl(rawData);
  const { pageToPdf, pdfFileName, saveFile } = await import("@big-brain/document-templates/pdf");
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  Object.assign(host.style, { position: "fixed", left: "-10000px", top: "0", width: "210mm", pointerEvents: "none", zIndex: "-1" });
  document.body.appendChild(host);
  const root = createRoot(host);
  try {
    flushSync(() => root.render(<DocumentPage data={data} headingLevel={1} />));
    await nextFrame();
    await nextFrame();
    const page = host.querySelector<HTMLElement>(".bbdoc-page");
    if (!page) throw new Error("The document could not be drawn.");
    const bytes = await pageToPdf(page, { title: [title, data.referenceNumber].filter(Boolean).join(" "), author: data.entityId === "lab" ? "Big-Matrix R&D Lab" : "Big-Matrix Solutions Ltd." });
    saveFile(bytes, pdfFileName(title, data.referenceNumber));
  } finally {
    root.unmount();
    host.remove();
  }
}
