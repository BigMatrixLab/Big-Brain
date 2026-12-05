"use client";

import { useEffect, useState } from "react";

/**
 * True once the page has scrolled more than `threshold` pixels. From tablets up
 * the page scrolls inside <main id="content"> (bb-frame), on phones the window
 * does; any scroll event on the document is caught and both are checked.
 */
export function useScrolled(threshold = 4): boolean {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const update = () => {
      const main = document.getElementById("content");
      setScrolled(window.scrollY > threshold || (main?.scrollTop ?? 0) > threshold);
    };
    update();
    document.addEventListener("scroll", update, { passive: true, capture: true });
    return () => document.removeEventListener("scroll", update, { capture: true });
  }, [threshold]);
  return scrolled;
}
