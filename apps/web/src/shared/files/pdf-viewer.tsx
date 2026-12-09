"use client";

import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Document, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";
import { Button, Note, Skeleton } from "@big-brain/ui";
import { PdfPageSlot } from "./pdf-page-slot";
import { PdfToolbar } from "./pdf-toolbar";
import { FIT_ZOOM, clampPage, currentPageAt, pageWidthFor, stepZoom } from "./pdf-math";

// The pdf.js worker is bundled from the same pdfjs-dist copy react-pdf uses. Client only (static export).
pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

const PAD = 16;
const FALLBACK_ASPECT = 1.414;

export interface PdfViewerProps {
  /** The blob object URL of the PDF (FilePreview makes it). */
  url: string;
  name: string;
}

/**
 * Our own PDF viewer: stacked page sheets, a slim toolbar, selectable text, working links. Pages draw lazily.
 * Loaded with next/dynamic from FilePreview so pdf.js is only fetched when a PDF is opened.
 */
export default function PdfViewer({ url, name }: PdfViewerProps) {
  const [attempt, setAttempt] = useState(0);
  const [pageCount, setPageCount] = useState(0);
  const [aspect, setAspect] = useState(FALLBACK_ASPECT);
  const [zoom, setZoom] = useState(FIT_ZOOM);
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const slots = useRef<(HTMLDivElement | null)[]>([]);
  const frame = useRef(0);

  useEffect(() => {
    if (!root) return;
    const observer = new ResizeObserver(([entry]) => entry && setContainerWidth(entry.contentRect.width));
    observer.observe(root);
    setContainerWidth(root.clientWidth);
    return () => observer.disconnect();
  }, [root]);

  const syncPage = useCallback(() => {
    if (!root) return;
    const tops = slots.current.slice(0, pageCount).map((node) => node?.offsetTop ?? 0);
    setPage(currentPageAt(tops, root.scrollTop, root.clientHeight));
  }, [root, pageCount]);

  const onScroll = () => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(syncPage);
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const goToPage = useCallback(
    (target: number) => {
      const next = clampPage(target, pageCount);
      const node = slots.current[next - 1];
      if (!root || !node) return;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      root.scrollTo({ top: node.offsetTop - PAD, behavior: reduce ? "auto" : "smooth" });
      setPage(next);
    },
    [root, pageCount],
  );

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const horizontalFree = !root || root.scrollWidth <= root.clientWidth;
    if (event.key === "PageDown" || (event.key === "ArrowRight" && horizontalFree)) goToPage(page + 1);
    else if (event.key === "PageUp" || (event.key === "ArrowLeft" && horizontalFree)) goToPage(page - 1);
    else if (event.key === "+" || event.key === "=") setZoom((z) => stepZoom(z, 1));
    else if (event.key === "-") setZoom((z) => stepZoom(z, -1));
    else return;
    event.preventDefault();
  };

  if (failed) {
    return (
      <div className="flex flex-col items-start gap-2 p-3">
        <Note tone="attention">Could not open this PDF. Use Open or Download below to read it in another app.</Note>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => {
            setFailed(false);
            setPageCount(0);
            setAttempt((n) => n + 1);
          }}
        >
          Retry
        </Button>
      </div>
    );
  }

  const width = pageWidthFor(containerWidth || 600, PAD, zoom);
  return (
    <div className="flex h-[520px] flex-col">
      {pageCount > 0 && (
        <PdfToolbar
          page={page}
          pageCount={pageCount}
          zoom={zoom}
          onGoToPage={goToPage}
          onZoomIn={() => setZoom((z) => stepZoom(z, 1))}
          onZoomOut={() => setZoom((z) => stepZoom(z, -1))}
          onFitWidth={() => setZoom(FIT_ZOOM)}
        />
      )}
      <div
        ref={setRoot}
        tabIndex={0}
        role="document"
        aria-label={`${name}, PDF pages`}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
        className="relative min-h-0 flex-1 overflow-auto bg-bg outline-none focus-visible:shadow-focus"
        style={{ padding: PAD }}
      >
        <Document
          key={attempt}
          file={url}
          externalLinkTarget="_blank"
          externalLinkRel="noopener noreferrer"
          onItemClick={({ pageNumber }) => goToPage(pageNumber)}
          onLoadSuccess={async (pdf) => {
            setPageCount(pdf.numPages);
            try {
              const first = await (await pdf.getPage(1)).getViewport({ scale: 1 });
              if (first.width > 0) setAspect(first.height / first.width);
            } catch {
              /* keep the A4 guess */
            }
          }}
          onLoadError={() => setFailed(true)}
          onSourceError={() => setFailed(true)}
          loading={<Skeleton shape="block" height={440} />}
          error={null}
          noData={null}
        >
          <div className="flex flex-col gap-4">
            {Array.from({ length: pageCount }, (_, index) => (
              <PdfPageSlot
                key={index}
                ref={(node) => {
                  slots.current[index] = node;
                }}
                pageNumber={index + 1}
                width={width}
                aspect={aspect}
                root={root}
              />
            ))}
          </div>
        </Document>
      </div>
    </div>
  );
}
