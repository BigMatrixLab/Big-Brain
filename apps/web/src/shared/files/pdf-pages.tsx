"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from "pdfjs-dist";

/**
 * Where pdf.js and its data files are served. `scripts/sync-themes.mjs` copies them from the pinned
 * pdfjs-dist into `public/pdfjs/` before every dev and build run, so the static export holds them.
 */
export const PDF_WORKER_URL = "/pdfjs/pdf.worker.min.mjs";
const PDF_DATA = { standardFontDataUrl: "/pdfjs/standard_fonts/", cMapUrl: "/pdfjs/cmaps/", cMapPacked: true, wasmUrl: "/pdfjs/wasm/" };

/** Pages within this distance of the visible area are drawn; others are cleared to save memory. */
const NEAR_MARGIN = "150% 0px";
/** iOS Safari refuses canvases above about 16.7 million pixels. */
const MAX_CANVAS_PIXELS = 16_000_000;

export interface PdfPagesProps {
  url: string;
  /** pdf.js could not open or draw the file. */
  onError: () => void;
  /** First page drawn. */
  onReady: () => void;
}

interface PdfPageProps {
  doc: PDFDocumentProxy;
  index: number;
  /** CSS width of the page in pixels. */
  width: number;
  /** Height over width of the first page, for the placeholder before this page is measured. */
  ratio: number;
  root: HTMLElement;
  register: (index: number, el: HTMLDivElement | null) => void;
  onDrawn: (index: number) => void;
  onFailed: () => void;
}

/** One page: a sized placeholder that draws its canvas only while it is near the visible area. */
function PdfPage({ doc, index, width, ratio, root, register, onDrawn, onFailed }: PdfPageProps) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(index === 0);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setNear(Boolean(entry?.isIntersecting)), { root, rootMargin: NEAR_MARGIN });
    observer.observe(el);
    return () => observer.disconnect();
  }, [root]);

  useEffect(() => {
    if (!near || width <= 0) return;
    let cancelled = false;
    let task: RenderTask | null = null;
    (async () => {
      try {
        const page = await doc.getPage(index + 1);
        const target = canvas.current;
        if (cancelled || !target) return;
        const base = page.getViewport({ scale: 1 });
        const scale = width / base.width;
        const cssHeight = Math.floor(base.height * scale);
        const pixels = width * cssHeight;
        const ratioCap = Math.sqrt(MAX_CANVAS_PIXELS / Math.max(1, pixels));
        const density = Math.min(window.devicePixelRatio || 1, ratioCap);
        const viewport = page.getViewport({ scale: scale * density });
        target.width = Math.floor(viewport.width);
        target.height = Math.floor(viewport.height);
        setHeight(cssHeight);
        const context = target.getContext("2d");
        if (!context) throw new Error("no canvas");
        task = page.render({ canvas: target, canvasContext: context, viewport });
        await task.promise;
        if (!cancelled) onDrawn(index);
      } catch {
        // A cancelled render rejects on purpose; anything else means the file cannot be shown.
        if (!cancelled) onFailed();
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
      // Free the bitmap of a page that scrolled away; the placeholder keeps its size.
      const target = canvas.current;
      if (target) {
        target.width = 0;
        target.height = 0;
      }
    };
  }, [near, width, doc, index, onDrawn, onFailed]);

  const cssHeight = height ?? Math.floor(width * ratio);
  return (
    <div
      ref={(el) => {
        box.current = el;
        register(index, el);
      }}
      className="shrink-0 bg-surface shadow-card"
      style={{ width: `${width}px`, height: `${cssHeight}px` }}
    >
      {/* Starts empty (not the default 300 x 150 bitmap); the effect sizes it when the page is near. */}
      <canvas ref={canvas} width={0} height={0} role="img" aria-label={`Page ${index + 1}`} className="block h-full w-full" />
    </div>
  );
}

/**
 * A PDF drawn page by page onto canvases (Android Chrome and iOS Safari do not show PDFs in an iframe).
 * pdf.js loads only when this mounts, and only pages near the visible area are drawn.
 */
export function PdfPages({ url, onError, onReady }: PdfPagesProps) {
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const boxes = useRef<Array<HTMLDivElement | null>>([]);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [ratio, setRatio] = useState(1.4142);
  const [width, setWidth] = useState(0);
  const [current, setCurrent] = useState(1);
  const callbacks = useRef({ onError, onReady });
  callbacks.current = { onError, onReady };

  // Open the document and measure its first page for the placeholders.
  useEffect(() => {
    let cancelled = false;
    let loading: PDFDocumentLoadingTask | null = null;
    setDoc(null);
    setCurrent(1);
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = PDF_WORKER_URL;
        loading = pdfjs.getDocument({ url, ...PDF_DATA });
        const loaded = await loading.promise;
        const first = (await loaded.getPage(1)).getViewport({ scale: 1 });
        if (cancelled) return;
        setRatio(first.height / first.width);
        setDoc(loaded);
      } catch {
        if (!cancelled) callbacks.current.onError();
      }
    })();
    return () => {
      cancelled = true;
      void loading?.destroy();
    };
  }, [url]);

  // Follow the width of the scroll area (2px less, so the shadow is not clipped).
  useEffect(() => {
    if (!root) return;
    const measure = () => setWidth(Math.max(0, Math.floor(root.clientWidth) - 2));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [root]);

  const register = useCallback((index: number, el: HTMLDivElement | null) => {
    boxes.current[index] = el;
  }, []);
  const onDrawn = useCallback((index: number) => {
    if (index === 0) callbacks.current.onReady();
  }, []);
  const onFailed = useCallback(() => callbacks.current.onError(), []);

  // "Page x of n": the last page whose top is in the upper third of the scroll area.
  const onScroll = () => {
    if (!root || !doc) return;
    const top = root.getBoundingClientRect().top;
    let page = 1;
    boxes.current.forEach((box, i) => {
      if (box && box.getBoundingClientRect().top - top <= root.clientHeight / 3) page = i + 1;
    });
    setCurrent(page);
  };

  const pages = doc && root && width > 0 ? Array.from({ length: doc.numPages }, (_, i) => i) : [];
  return (
    <div className="relative flex h-full min-h-0 flex-col">
      <div
        ref={setRoot}
        tabIndex={0}
        role="region"
        aria-label="PDF pages"
        onScroll={onScroll}
        className="flex min-h-0 flex-1 flex-col items-center gap-3 overflow-y-auto overscroll-contain rounded-control bg-bg"
      >
        {doc && root
          ? pages.map((i) => (
              <PdfPage key={i} doc={doc} index={i} width={width} ratio={ratio} root={root} register={register} onDrawn={onDrawn} onFailed={onFailed} />
            ))
          : null}
      </div>
      {doc ? (
        <p role="status" className="type-meta m-0 pt-2 text-center text-text-muted">
          Page {current} of {doc.numPages}
        </p>
      ) : null}
    </div>
  );
}
