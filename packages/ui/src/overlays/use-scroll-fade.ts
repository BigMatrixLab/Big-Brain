"use client";

import { useEffect, type RefObject } from "react";

/**
 * Marks a sideways-scrolling track with `data-fade="start"`, `"end"` or `"start end"`
 * while more of it is hidden on that side, and removes the attribute when it all fits.
 * Standard fades those edges with a mask (v4/nav.css); FUI has no rule for it.
 * Set on the element directly, not through React, so re-renders never clear it.
 */
export function useScrollFade<T extends HTMLElement>(ref: RefObject<T | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const sides: string[] = [];
      if (max > 1) {
        if (el.scrollLeft > 1) sides.push("start");
        if (el.scrollLeft < max - 1) sides.push("end");
      }
      if (sides.length) el.setAttribute("data-fade", sides.join(" "));
      else el.removeAttribute("data-fade");
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    if (observer) {
      observer.observe(el);
      for (const child of Array.from(el.children)) observer.observe(child);
    }
    void document.fonts?.ready.then(update);
    return () => {
      el.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, [ref]);
}
