"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import { Page } from "react-pdf";
import { Skeleton } from "@big-brain/ui";

export interface PdfPageSlotProps {
  pageNumber: number;
  width: number;
  /** Height divided by width of page 1, used to size the skeleton until this page has rendered once. */
  aspect: number;
  root: HTMLElement | null;
}

/**
 * One page sheet. It draws the page only while it is within a screen or two of the viewport, and keeps its
 * last measured height when it is not, so the scroll position stays put and a 100 page file stays light.
 */
export const PdfPageSlot = forwardRef<HTMLDivElement, PdfPageSlotProps>(function PdfPageSlot(
  { pageNumber, width, aspect, root },
  forwardedRef,
) {
  const holder = useRef<HTMLDivElement | null>(null);
  const [near, setNear] = useState(pageNumber <= 2);
  const [height, setHeight] = useState<number | null>(null);

  useEffect(() => {
    const node = holder.current;
    if (!node || !root) return;
    const observer = new IntersectionObserver(([entry]) => entry && setNear(entry.isIntersecting), { root, rootMargin: "800px 0px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [root]);

  // A new width changes the page height; forget the measurement so the skeleton matches again.
  useEffect(() => setHeight(null), [width]);

  const boxHeight = height ?? Math.round(width * aspect);
  return (
    <div
      ref={(node) => {
        holder.current = node;
        if (typeof forwardedRef === "function") forwardedRef(node);
        else if (forwardedRef) forwardedRef.current = node;
      }}
      data-page={pageNumber}
      className="mx-auto overflow-hidden rounded-[2px] bg-white shadow-card"
      style={{ width, minHeight: near ? undefined : boxHeight }}
    >
      {near ? (
        <Page
          pageNumber={pageNumber}
          width={width}
          renderTextLayer
          renderAnnotationLayer
          loading={<Skeleton shape="block" width={width} height={boxHeight} />}
          onRenderSuccess={() => {
            const rendered = holder.current?.offsetHeight;
            if (rendered) setHeight(rendered);
          }}
        />
      ) : (
        <Skeleton shape="block" width={width} height={boxHeight} />
      )}
    </div>
  );
});
