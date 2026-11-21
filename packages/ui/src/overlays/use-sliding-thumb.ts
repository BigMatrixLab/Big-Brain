"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * Places a thumb element under the selected item of a track (Tabs, SegmentedControl).
 * The thumb is measured from the selected item on selection, resize and font load.
 * Until it is placed, `ready` is false and the CSS draws the selected item itself,
 * so the selection shows without JavaScript too.
 */
export function useSlidingThumb<T extends HTMLElement>(selector: string, selectedKey: unknown) {
  const trackRef = useRef<T | null>(null);
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const [ready, setReady] = useState(false);

  useLayoutEffect(() => {
    const track = trackRef.current;
    const thumb = thumbRef.current;
    if (!track || !thumb) return;
    let cancelled = false;
    const place = () => {
      if (cancelled) return;
      const selected = track.querySelector<HTMLElement>(selector);
      // Hidden (FUI hides the thumb) or nothing selected: leave the CSS fallback on.
      if (!selected || thumb.offsetParent === null) {
        setReady(false);
        return;
      }
      thumb.style.width = `${selected.offsetWidth}px`;
      thumb.style.height = `${selected.offsetHeight}px`;
      thumb.style.transform = `translate(${selected.offsetLeft}px, ${selected.offsetTop}px)`;
      // Commit the first position before the slide transition switches on.
      void thumb.offsetWidth;
      setReady(true);
    };
    place();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    if (observer) {
      observer.observe(track);
      // Not the thumb itself: its width animates, which would re-measure on every frame.
      for (const child of Array.from(track.children)) if (child !== thumb) observer.observe(child);
    }
    void document.fonts?.ready.then(place);
    return () => {
      cancelled = true;
      observer?.disconnect();
    };
  }, [selector, selectedKey]);

  return { trackRef, thumbRef, ready };
}
