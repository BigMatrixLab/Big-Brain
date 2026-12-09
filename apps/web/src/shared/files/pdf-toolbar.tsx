"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { ChevronDown, ChevronUp, Maximize2, Minus, Plus } from "lucide-react";
import { IconButton } from "@big-brain/ui";
import { MAX_ZOOM, MIN_ZOOM, zoomPercent } from "./pdf-math";

export interface PdfToolbarProps {
  page: number;
  pageCount: number;
  zoom: number;
  onGoToPage: (page: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitWidth: () => void;
}

/** Slim viewer controls: page jump on the left, zoom on the right. Sits above the page list, never over it. */
export function PdfToolbar({ page, pageCount, zoom, onGoToPage, onZoomIn, onZoomOut, onFitWidth }: PdfToolbarProps) {
  const [draft, setDraft] = useState(String(page));
  useEffect(() => setDraft(String(page)), [page]);

  const commit = () => {
    const value = Number.parseInt(draft, 10);
    if (Number.isNaN(value)) setDraft(String(page));
    else onGoToPage(value);
  };
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") setDraft(String(page));
    event.stopPropagation();
  };

  return (
    <div role="toolbar" aria-label="PDF controls" className="flex flex-wrap items-center justify-between gap-2 border-b border-separator bg-surface-raised px-2 py-1">
      <div className="flex items-center gap-1">
        <IconButton label="Previous page" icon={ChevronUp} size="sm" shortcut="PageUp" disabled={page <= 1} onClick={() => onGoToPage(page - 1)} />
        <IconButton label="Next page" icon={ChevronDown} size="sm" shortcut="PageDown" disabled={page >= pageCount} onClick={() => onGoToPage(page + 1)} />
        <label className="type-ui flex items-center gap-1.5 text-text-muted">
          Page
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={pageCount}
            value={draft}
            aria-label={`Go to page, 1 to ${pageCount}`}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            onKeyDown={onKey}
            className="type-ui h-8 w-14 rounded-control border border-control-border bg-surface px-1 text-center text-text outline-none focus-visible:shadow-focus pointer-coarse:h-11"
          />
          of {pageCount}
        </label>
      </div>
      <div className="flex items-center gap-1">
        <IconButton label="Zoom out" icon={Minus} size="sm" shortcut="-" disabled={zoom <= MIN_ZOOM} onClick={onZoomOut} />
        <span className="type-ui min-w-10 text-center text-text-muted" aria-live="polite">
          {zoomPercent(zoom)}%
        </span>
        <IconButton label="Zoom in" icon={Plus} size="sm" shortcut="+" disabled={zoom >= MAX_ZOOM} onClick={onZoomIn} />
        <IconButton label="Fit width" icon={Maximize2} size="sm" onClick={onFitWidth} />
      </div>
    </div>
  );
}
