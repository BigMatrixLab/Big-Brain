"use client";

import { forwardRef, useCallback, useEffect, useId, useImperativeHandle, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { cx } from "./cx";

export interface CardScrollProps {
  children: ReactNode;
  /** Classes for the scrolling element (the card body). */
  className?: string;
  style?: CSSProperties;
  id?: string;
  /**
   * "viewport": where the theme caps long cards (FUI), the cap is the room left
   * between the body's top and the bottom of the window, so the whole card
   * fits on screen and the rest scrolls inside with the arrow bar. Shorter
   * content keeps its own height. Standard sets no cap and ignores it.
   */
  fit?: "viewport";
}

/** Smallest body height a viewport-fitted card gets, so it stays usable on short windows. */
const FIT_MIN = 160;

/** Sets `--bb-fit-max` on the body: window height minus its top on the page, the card's foot and the page's bottom padding. */
function useViewportFit(viewRef: { current: HTMLDivElement | null }, active: boolean) {
  useEffect(() => {
    const view = viewRef.current;
    if (!active || !view || typeof ResizeObserver === "undefined") return;
    const card = view.closest<HTMLElement>(".bb-panel, .bb-tablecard, .bb-list") ?? view.parentElement ?? view;
    const page = view.closest<HTMLElement>("main") ?? document.body;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = view.getBoundingClientRect();
        const top = box.top + window.scrollY;
        // Everything of the card under the body: the arrow bar when shown, the foot, the frame.
        const below = card.getBoundingClientRect().bottom - box.bottom;
        const pad = parseFloat(getComputedStyle(page).paddingBottom) || 0;
        const room = Math.max(FIT_MIN, Math.floor(window.innerHeight - top - below - pad));
        const next = `${room}px`;
        if (view.style.getPropertyValue("--bb-fit-max") !== next) view.style.setProperty("--bb-fit-max", next);
      });
    };
    // Recheck when the window, the page above (headers that load late) or the card itself changes size.
    const resize = new ResizeObserver(fit);
    resize.observe(page);
    resize.observe(card);
    window.addEventListener("resize", fit);
    fit();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      window.removeEventListener("resize", fit);
      view.style.removeProperty("--bb-fit-max");
    };
  }, [viewRef, active]);
}

/**
 * The body of a card that can get long. The theme sets the height cap: FUI
 * limits long cards and this adds the concept's arrow bar under the body
 * (scroll down a page; at the end, back to the top). Standard sets no cap,
 * so the body never overflows and no bar is shown. Wheel, touch and
 * keyboard scrolling work as usual.
 */
export const CardScroll = forwardRef<HTMLDivElement, CardScrollProps>(function CardScroll({ children, className, style, id, fit }, ref) {
  const viewRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => viewRef.current as HTMLDivElement);
  useViewportFit(viewRef, fit === "viewport");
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
      <div ref={viewRef} id={viewId} className={cx("bb-cardscroll", fit === "viewport" && "bb-cardscroll--fit", overflow && "is-overflowing", className)} style={style} onScroll={measure}>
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
