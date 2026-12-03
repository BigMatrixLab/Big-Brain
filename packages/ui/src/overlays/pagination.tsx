"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import { cx } from "../lib/cx";
import { useGlide } from "../lib/glide";
import { getPageItems, rangeParts } from "./page-items";

// Layout only; Standard's CSS already does this, FUI's does not yet.
const GLUE = "bb-pages__step inline-flex items-center gap-1 disabled:cursor-not-allowed disabled:opacity-[var(--opacity-disabled)]";

export interface PaginationProps {
  /** Current page, starting at 1. */
  page: number;
  /** Items per page. */
  pageSize: number;
  /** Total items in the list. */
  total: number;
  onPageChange: (page: number) => void;
  /** Shows "21 to 40 of 312". On by default: the total is always visible. */
  showRange?: boolean;
  /** Plural noun after the total, such as "requests": "Showing 26 to 50 of 132 requests". */
  noun?: string;
  /** Pages shown either side of the current one. */
  siblings?: number;
  className?: string;
}

/** Page through long tables. Spec: design/components/standard/Pagination. */
export function Pagination({
  page,
  pageSize,
  total,
  onPageChange,
  showRange = true,
  noun,
  siblings = 1,
  className,
}: PaginationProps) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pageCount);
  const navRef = useRef<HTMLElement>(null);
  useGlide(navRef, "button:not(.bb-pages__step)");
  const go = (target: number) => {
    if (target !== current && target >= 1 && target <= pageCount) onPageChange(target);
  };
  const range = rangeParts(current, pageSize, total);
  const tail = noun ? ` ${noun}` : "";

  return (
    <nav ref={navRef} aria-label="Pagination" className={cx("bb-pages flex-wrap", className)}>
      {/* Disabled rather than hidden on the first page, so the layout does not jump. */}
      {/* Standard draws the arrows as raised round buttons; the word stays as their name. */}
      <button type="button" className={cx("bb-pages__arrow", GLUE)} disabled={current === 1} onClick={() => go(current - 1)}>
        <ChevronLeft className="bb-ico" aria-hidden />
        <span className="standard:sr-only">Previous</span>
      </button>
      {getPageItems(current, pageCount, siblings).map((item) =>
        item.type === "gap" ? (
          <span key={item.key} className="bb-muted bb-pages__gap" aria-hidden>
            <span className="standard:hidden">...</span>
            <span className="fui:hidden">{"…"}</span>
          </span>
        ) : (
          <button
            key={item.page}
            type="button"
            className="bb-pages__num"
            aria-current={item.page === current ? "page" : undefined}
            aria-label={`Page ${item.page}`}
            onClick={() => go(item.page)}
          >
            {item.page}
          </button>
        ),
      )}
      <button
        type="button"
        className={cx("bb-pages__arrow", GLUE)}
        disabled={current === pageCount}
        onClick={() => go(current + 1)}
      >
        <span className="standard:sr-only">Next</span>
        <ChevronRight className="bb-ico" aria-hidden />
      </button>
      {/* After the steps for FUI; Standard moves it to the start with CSS order. */}
      {showRange ? (
        <span className="bb-pages__info" aria-live="polite">
          {/* FUI keeps the short range as one run of text; Standard says it in words. */}
          <span className="standard:hidden">{`${range.shown} of ${range.total}${tail}`}</span>
          <span className="fui:hidden">
            Showing <span className="bb-pages__shown">{range.shown}</span>
            {` of ${range.total}${tail}`}
          </span>
        </span>
      ) : null}
    </nav>
  );
}
