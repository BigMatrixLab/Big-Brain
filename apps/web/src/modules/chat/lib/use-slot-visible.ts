"use client";

import { useEffect, useLayoutEffect, useState } from "react";

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * True while the element takes up room on screen. Standard's context panel hides itself
 * (display: none) on narrow windows, when the sidebar is collapsed and in FUI, which never
 * shows it, so a page that portals into the panel keeps its own copy where this is false.
 */
export function useSlotVisible(slot: HTMLElement | null): boolean {
  const [visible, setVisible] = useState(false);
  useIsomorphicLayoutEffect(() => {
    if (!slot || typeof ResizeObserver === "undefined") {
      setVisible(false);
      return;
    }
    const read = () => setVisible(slot.offsetWidth > 0 && slot.offsetHeight > 0);
    read();
    const observer = new ResizeObserver(read);
    observer.observe(slot);
    return () => observer.disconnect();
  }, [slot]);
  return visible;
}
