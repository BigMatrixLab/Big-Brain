"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { A4_PX, DocumentPage, type DocumentRenderData } from "@big-brain/document-templates";
import { cx } from "@big-brain/ui";
import { useSignedRenderData } from "../lib/use-signature-url";

export interface ScaledDocumentProps {
  data: DocumentRenderData;
  /** Title level inside the page: 2 inside app pages that have their own h1. */
  headingLevel?: 1 | 2 | 3;
  /** Never scale above this. Default 1 (actual size). */
  maxScale?: number;
  className?: string;
}

/**
 * The real A4 render, scaled down to the width it is given. In print the
 * scaling is dropped, so the browser prints the page at actual size.
 */
export function ScaledDocument({ data: rawData, headingLevel = 2, maxScale = 1, className }: ScaledDocumentProps) {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    const measure = () => setScale(Math.min(maxScale, el.clientWidth / A4_PX.width));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [maxScale]);

  const { data } = useSignedRenderData(rawData);
  const s = scale ?? 0;
  return (
    <div ref={outer} className={cx("w-full print:w-auto", className)}>
      <div
        className="mx-auto overflow-hidden border border-separator shadow-card print:h-auto! print:w-auto! print:overflow-visible print:border-0 print:shadow-none"
        style={{ width: A4_PX.width * s, height: A4_PX.height * s, visibility: scale === null ? "hidden" : undefined }}
      >
        <div className="origin-top-left print:w-auto! print:transform-none!" style={{ transform: `scale(${s})`, width: A4_PX.width }}>
          <DocumentPage data={data} headingLevel={headingLevel} />
        </div>
      </div>
    </div>
  );
}
