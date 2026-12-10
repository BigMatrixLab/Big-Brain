"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { POSTER_BLANK_FROM, POSTER_HEIGHT, POSTER_WIDTH } from "../lib/poster-brief";
import { posterBoxHeight, posterDocument, posterScale } from "../lib/poster-frame";

/**
 * An uploaded poster at any width. The page is drawn on its 1600 x 900 canvas inside a sandboxed frame (no scripts,
 * no network) and shrunk to fit. `children` sit over the bottom band that the poster leaves empty.
 */
export function PosterFrame({ html, children, label }: { html: string; children?: ReactNode; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  return (
    <div ref={box} className="relative w-full overflow-hidden rounded-card border border-separator shadow-card" style={{ height: posterBoxHeight(width) || undefined, aspectRatio: "16 / 9" }}>
      <iframe
        title={label}
        sandbox=""
        srcDoc={posterDocument(html)}
        tabIndex={-1}
        className="pointer-events-none absolute left-0 top-0 border-0"
        style={{ width: POSTER_WIDTH, height: POSTER_HEIGHT, transform: `scale(${posterScale(width)})`, transformOrigin: "top left" }}
      />
      {children ? (
        <div className="absolute inset-x-0 bottom-0 flex items-center justify-center" style={{ top: `${(POSTER_BLANK_FROM / POSTER_HEIGHT) * 100}%` }}>
          {children}
        </div>
      ) : null}
    </div>
  );
}
