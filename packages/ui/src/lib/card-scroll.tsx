"use client";

import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cx } from "./cx";

export interface CardScrollProps {
  children: ReactNode;
  /** Classes for the scrolling element (the card body). */
  className?: string;
  style?: CSSProperties;
  id?: string;
}

/**
 * The body of a card that can get long. The theme sets the height cap: FUI
 * limits long cards and this adds the concept's arrow bar under the body
 * (scroll down a page; at the end, back to the top). Standard sets no cap,
 * so the body never overflows and no bar is shown. Wheel, touch and
 * keyboard scrolling work as usual.
 */
export const CardScroll = forwardRef<HTMLDivElement, CardScrollProps>(function CardScroll({ children, className, style, id }, ref) {
  const viewRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => viewRef.current as HTMLDivElement);
  const autoId = useId();
  const viewId = id ?? `${autoId}-view`;
  const [overflow, setOverflow] = useState(false);
  const [atEnd, setAtEnd] = useState(false);

  const measure = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    const over = view.scrollHeight > view.clientHeight + 1;
    setOverflow(over);
    setAtEnd(over && view.scrollTop + view.clientHeight >= view.scrollHeight - 2);
  }, []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(measure);
    const watch = () => {
      resize.disconnect();
      resize.observe(view);
      for (const child of Array.from(view.children)) resize.observe(child);
      measure();
    };
    const mutate = new MutationObserver(watch);
    mutate.observe(view, { childList: true });
    watch();
    return () => {
      resize.disconnect();
      mutate.disconnect();
    };
  }, [measure]);

  const step = () => {
    const view = viewRef.current;
    if (!view) return;
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (atEnd) view.scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" });
    else view.scrollBy({ top: Math.round(view.clientHeight * 0.8), behavior: smooth ? "smooth" : "auto" });
  };

  return (
    <>
      <div ref={viewRef} id={viewId} className={cx("bb-cardscroll", overflow && "is-overflowing", className)} style={style} onScroll={measure}>
        {children}
      </div>
      {overflow ? (
        <button
          type="button"
          className={cx("bb-cardscroll__arrow", atEnd && "is-end")}
          aria-controls={viewId}
          aria-label={atEnd ? "Back to the top" : "Scroll down"}
          title={atEnd ? "Back to the top" : "Scroll down"}
          onClick={step}
        />
      ) : null}
    </>
  );
});
