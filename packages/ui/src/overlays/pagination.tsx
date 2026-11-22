"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef } from "react";
import { cx } from "../lib/cx";
import { useGlide } from "../lib/glide";
import { describeRange, getPageItems } from "./page-items";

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

  return (
    <nav ref={navRef} aria-label="Pagination" className={cx("bb-pages flex-wrap", className)}>
      {/* Disabled rather than hidden on the first page, so the layout does not jump. */}
      <button type="button" className={GLUE} disabled={current === 1} onClick={() => go(current - 1)}>
        <ChevronLeft className="bb-ico" aria-hidden />
        Previous
      </button>
      {getPageItems(current, pageCount, siblings).map((item) =>
        item.type === "gap" ? (
          <span key={item.key} className="bb-muted" aria-hidden>
            ...
          </span>
        ) : (
          <button
            key={item.page}
            type="button"
            aria-current={item.page === current ? "page" : undefined}
            aria-label={`Page ${item.page}`}
            onClick={() => go(item.page)}
          >
            {item.page}
          </button>
        ),
      )}
      <button type="button" className={GLUE} disabled={current === pageCount} onClick={() => go(current + 1)}>
        Next
        <ChevronRight className="bb-ico" aria-hidden />
      </button>
      {showRange ? (
        <span className="bb-pages__info" aria-live="polite">
          {describeRange(current, pageSize, total)}
        </span>
      ) : null}
    </nav>
  );
}
