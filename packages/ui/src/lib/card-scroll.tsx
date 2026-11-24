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
  /**
   * More rows can be loaded. Reaching the end of the body (scrolling, or the
   * arrow) calls it once, and at the end the arrow loads instead of jumping
   * back to the top. Leave out when everything is loaded.
   */
  onReachEnd?: () => void;
}

/** Smallest body height a viewport-fitted card gets, so it stays usable on short windows. */
const FIT_MIN = 160;

/**
 * Sets `--bb-fit-max` on the body. The room is the window height minus the
 * body's top on the page, the card's foot and the page's bottom padding.
 * - "viewport": the body takes exactly that room (at least FIT_MIN).
 * - "grow" (every other card): the cap is the theme's --bb-card-max (640px
 *   on PC, less on tablets and phones); when the window has more room below
 *   the card than that, a long card grows into it, down to the window's
 *   bottom. Cards further down the page have no room left and keep the cap.
 * The room is measured from the card's place on the page, not the scroll
 * position, so cards do not change height while scrolling.
 */
function useViewportFit(viewRef: { current: HTMLDivElement | null }, mode: "viewport" | "grow") {
  useEffect(() => {
    const view = viewRef.current;
    if (!view || typeof ResizeObserver === "undefined") return;
    // A body inside another card body scrolls with its parent.
    if (view.parentElement?.closest(".bb-cardscroll")) return;
    const card = view.closest<HTMLElement>(".bb-panel, .bb-tablecard, .bb-list") ?? view.parentElement ?? view;
    const page = view.closest<HTMLElement>("main") ?? document.body;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = view.getBoundingClientRect();
        // Where the body starts on the page, scrolled to the top: the window's scroll, plus <main>'s own
        // when the page scrolls inside it (the app shell scrolls <main> below its sticky top bar).
        const top = box.top + window.scrollY + (page === document.body ? 0 : page.scrollTop);
        // Everything of the card under the body: the arrow bar when shown, the foot, the frame.
        const below = card.getBoundingClientRect().bottom - box.bottom;
        const pad = parseFloat(getComputedStyle(page).paddingBottom) || 0;
        const room = Math.floor(window.innerHeight - top - below - pad);
        let next: string;
        if (mode === "viewport") next = `${Math.max(FIT_MIN, room)}px`;
        else {
          const cap = parseFloat(getComputedStyle(view).getPropertyValue("--bb-card-max"));
          if (!Number.isFinite(cap)) return;
          next = `${Math.max(cap, room)}px`;
        }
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
  }, [viewRef, mode]);
}

/**
 * The body of a card that can get long. The theme sets the height cap: FUI
 * limits long cards and this adds the concept's arrow bar under the body
 * (scroll down a page; at the end, back to the top). Standard sets no cap,
 * so the body never overflows and no bar is shown. Wheel, touch and
 * keyboard scrolling work as usual.
 */
export const CardScroll = forwardRef<HTMLDivElement, CardScrollProps>(function CardScroll({ children, className, style, id, fit, onReachEnd }, ref) {
  const viewRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => viewRef.current as HTMLDivElement);
  useViewportFit(viewRef, fit === "viewport" ? "viewport" : "grow");
  const autoId = useId();
  const viewId = id ?? `${autoId}-view`;
  const [overflow, setOverflow] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const reachEnd = useRef(onReachEnd);
  reachEnd.current = onReachEnd;
  const canLoad = onReachEnd !== undefined;
  // Load the next batch once each time the end is reached; new rows move the end away again.
  useEffect(() => {
    if (atEnd && canLoad) reachEnd.current?.();
  }, [atEnd, canLoad]);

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
    if (atEnd && reachEnd.current) reachEnd.current();
    else if (atEnd) view.scrollTo({ top: 0, behavior: smooth ? "smooth" : "auto" });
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
          className={cx("bb-cardscroll__arrow", atEnd && !canLoad && "is-end")}
          aria-controls={viewId}
          aria-label={atEnd ? (canLoad ? "Load more" : "Back to the top") : "Scroll down"}
          title={atEnd ? (canLoad ? "Load more" : "Back to the top") : "Scroll down"}
          onClick={step}
        />
      ) : null}
    </>
  );
});
