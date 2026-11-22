import { useLayoutEffect, useRef, type RefObject } from "react";

/** How long the closing animation runs; matches `bb-*-out` in the theme CSS. */
const EXIT_MS = 260;

/**
 * A copy of an overlay taken while it is still on the page: same markup,
 * scroll positions and field values, inert and hidden from assistive tech.
 * `play()` puts it back for the closing animation and removes it after.
 */
function snapshot(el: HTMLElement): () => void {
  const ghost = el.cloneNode(true) as HTMLElement;
  const from = [el, ...Array.from(el.querySelectorAll<HTMLElement>("*"))];
  const to = [ghost, ...Array.from(ghost.querySelectorAll<HTMLElement>("*"))];
  const scrolls: Array<[number, number, number]> = [];
  from.forEach((node, i) => {
    if (node.scrollTop || node.scrollLeft) scrolls.push([i, node.scrollTop, node.scrollLeft]);
    const copy = to[i];
    if (copy && (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement || node instanceof HTMLSelectElement)) {
      (copy as HTMLInputElement).value = node.value;
    }
  });
  // No duplicate ids, and nothing that looks like an open dialog to scripts or tests.
  for (const node of to) {
    node.removeAttribute("id");
    node.removeAttribute("aria-modal");
  }
  ghost.removeAttribute("data-bb-overlay");
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  ghost.setAttribute("data-state", "closing");
  ghost.style.pointerEvents = "none";

  return () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    document.body.appendChild(ghost);
    for (const [i, top, left] of scrolls) {
      const node = to[i];
      if (node) {
        node.scrollTop = top;
        node.scrollLeft = left;
      }
    }
    window.setTimeout(() => ghost.remove(), EXIT_MS + 40);
  };
}

/**
 * Plays an overlay's closing animation however it closes: `open` turning
 * false, or the whole component unmounting (`{open && <Sheet />}`). The
 * overlay root (`ref`) is copied while still on the page and the copy
 * animates out with `data-state="closing"`. Opening uses CSS animations.
 */
export function useExitAnimation(ref: RefObject<HTMLElement | null>, open: boolean): void {
  const wasOpen = useRef(false);
  const pending = useRef<(() => void) | null>(null);

  // Closed by its prop: this render still sees the overlay on the page, so copy it now.
  if (wasOpen.current && !open && !pending.current && ref.current?.isConnected) {
    pending.current = snapshot(ref.current);
  }

  useLayoutEffect(() => {
    wasOpen.current = open;
    if (!open && pending.current) {
      pending.current();
      pending.current = null;
    }
  }, [open]);

  // Unmounted while open. Strict mode runs this cleanup without removing the
  // DOM, so the copy only plays once the overlay has really left the page.
  useLayoutEffect(() => {
    const target = ref;
    return () => {
      const el = target.current;
      if (!wasOpen.current || !el?.isConnected) return;
      const play = snapshot(el);
      queueMicrotask(() => {
        if (!el.isConnected) play();
      });
    };
  }, [ref]);
}
