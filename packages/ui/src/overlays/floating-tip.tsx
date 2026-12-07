"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEventHandler, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cx } from "../lib/cx";
import { useIsClient } from "./dom";

const EDGE = 8;
const GAP = 8;
/** Where the arrow's centre sits from the tooltip's left edge when nothing pushes it. */
const ARROW = 19;

export interface FloatingTipProps {
  /** The element the tooltip points at (HTML or an SVG mark). Nothing shows while it is null. */
  anchor: Element | null;
  children: ReactNode;
  id?: string;
  role?: string;
  /** Hidden from screen readers when the anchor already carries the same text. */
  ariaHidden?: boolean;
  /** Keep it mounted but hidden (the Tooltip component, for aria-describedby). */
  hidden?: boolean;
  /** "above" puts it over the anchor when there is room (split bars, so it never covers the list under them). */
  placement?: "below" | "above";
  /** Slide to the new spot when the anchor changes (chart tooltips moving from mark to mark) instead of jumping. */
  glide?: boolean;
  className?: string;
  onPointerEnter?: PointerEventHandler<HTMLSpanElement>;
  onPointerLeave?: PointerEventHandler<HTMLSpanElement>;
}

/**
 * A `bb-tooltip` drawn on the page's top layer (a portal with fixed
 * position), so no card, scroll area or clipped frame cuts it off. It sits
 * under its anchor with the arrow pointing at the anchor's centre, stays
 * inside the viewport, flips above when there is no room below, and follows
 * the anchor when the page or a card scrolls.
 */
export function FloatingTip({ anchor, children, id, role, ariaHidden, hidden, placement = "below", glide, className, onPointerEnter, onPointerLeave }: FloatingTipProps) {
  const isClient = useIsClient();
  const tipRef = useRef<HTMLSpanElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number; arrow: number; above: boolean } | null>(null);
  // Gliding starts a frame after the first placement, so the tooltip appears in place and only later moves slide.
  const [settled, setSettled] = useState(false);
  const shown = Boolean(anchor) && !hidden;
  useEffect(() => {
    if (!glide) return;
    if (!shown) {
      setSettled(false);
      return;
    }
    if (!place || settled) return;
    const frame = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(frame);
  }, [glide, shown, place, settled]);

  const measure = useCallback(() => {
    const tip = tipRef.current;
    if (!anchor || !tip || hidden) return;
    const box = anchor.getBoundingClientRect();
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    const viewW = document.documentElement.clientWidth;
    const viewH = document.documentElement.clientHeight;
    const centre = box.left + Math.min(box.width / 2, 24);
    const left = Math.round(Math.max(EDGE, Math.min(centre - ARROW, viewW - EDGE - width)));
    const below = box.bottom + GAP;
    const roomAbove = box.top - GAP - height >= EDGE;
    const above = placement === "above" ? roomAbove : below + height > viewH - EDGE && roomAbove;
    const top = Math.round(above ? box.top - GAP - height : below);
    const arrow = Math.round(Math.max(8, Math.min(centre - left, width - 8)));
    setPlace((p) => (p && p.left === left && p.top === top && p.arrow === arrow && p.above === above ? p : { left, top, arrow, above }));
  }, [anchor, hidden, placement]);

  useLayoutEffect(() => {
    measure();
  });

  useLayoutEffect(() => {
    if (!anchor || hidden) return;
    let frame = 0;
    const follow = () => {
      // Scrolling and resizing move it at once; only moving between marks glides.
      setSettled(false);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [anchor, hidden, measure]);

  if (!isClient || (!anchor && !hidden)) return null;
  const style = {
    position: "fixed",
    left: place?.left ?? -9999,
    top: place?.top ?? -9999,
    maxWidth: "min(320px, calc(100vw - 16px))",
    "--arrow-x": `${place?.arrow ?? ARROW}px`,
  } as CSSProperties;

  return createPortal(
    <span
      ref={tipRef}
      id={id}
      role={role}
      aria-hidden={ariaHidden || undefined}
      data-bb-overlay=""
      className={cx("bb-tooltip bb-tooltip--floating z-[1000] w-max", place?.above && "is-above", glide && settled && "is-gliding", (hidden || !anchor) && "hidden", className)}
      style={style}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      {children}
    </span>,
    document.body,
  );
}
