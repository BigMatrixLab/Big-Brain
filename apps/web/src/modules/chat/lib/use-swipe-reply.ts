import { useEffect, useRef, type PointerEvent } from "react";

/** How far left a finger must go before letting go replies. */
const REPLY_AT = 56;
const MAX_SHIFT = 76;
/** Movement before we decide whether it is a swipe or a scroll. */
const SLOP = 10;

/** What the finger is doing after `dx`, `dy` pixels: only a mostly sideways move to the left is a swipe. */
export function swipeIntent(dx: number, dy: number): "wait" | "swipe" | "ignore" {
  if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return "wait";
  return dx < 0 && Math.abs(dx) > Math.abs(dy) * 1.5 ? "swipe" : "ignore";
}

/** Follows the finger up to the reply point, then slows down. */
export function swipeShift(dx: number): number {
  const left = Math.max(0, -dx);
  return left <= REPLY_AT ? left : Math.min(MAX_SHIFT, REPLY_AT + (left - REPLY_AT) * 0.3);
}

/** Sliders, text boxes and anything that itself scrolls sideways (a code block) keep their own swipe. */
function ownsSwipe(target: Element, row: Element): boolean {
  if (target.closest("input, textarea, select, video, audio, [contenteditable=true], [role=slider], [role=menu]")) return true;
  for (let el: Element | null = target; el && el !== row; el = el.parentElement) {
    if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
  }
  return false;
}

/**
 * Swipe a message to the left to reply, as in WhatsApp. Touch only; the row moves with the finger without rendering.
 * The row needs `touch-action: pan-y` so the browser keeps scrolling up and down and leaves sideways moves to us.
 */
export function useSwipeReply(onReply: (() => void) | undefined) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; active: boolean; armed: boolean } | null>(null);
  const settle = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(settle.current), []);

  if (!onReply) return { ref, handlers: {} };

  const release = () => {
    const row = ref.current;
    const wasActive = drag.current?.active;
    drag.current = null;
    if (!row || !wasActive) return;
    row.removeAttribute("data-swipe");
    row.style.transition = "transform 160ms ease-out";
    row.style.transform = "translateX(0)";
    // No transform at rest: it would trap the row's menus inside it.
    settle.current = window.setTimeout(() => {
      row.style.transition = "";
      row.style.transform = "";
    }, 180);
  };

  return {
    ref,
    handlers: {
      onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
        drag.current = null;
        if (e.pointerType !== "touch" || !e.isPrimary || ownsSwipe(e.target as Element, e.currentTarget)) return;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, active: false, armed: false };
      },
      onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
        const d = drag.current;
        const row = ref.current;
        if (!d || !row || e.pointerId !== d.id) return;
        const dx = e.clientX - d.x;
        if (!d.active) {
          const intent = swipeIntent(dx, e.clientY - d.y);
          if (intent === "wait") return;
          if (intent === "ignore") {
            drag.current = null;
            return;
          }
          d.active = true;
          window.clearTimeout(settle.current);
          row.style.transition = "none";
          // From here the row gets every event, so links and the tap-for-tools under the finger stay quiet.
          row.setPointerCapture(e.pointerId);
        }
        row.style.transform = `translateX(${-swipeShift(dx)}px)`;
        const armed = -dx >= REPLY_AT;
        if (armed && !d.armed) navigator.vibrate?.(10);
        d.armed = armed;
        row.dataset.swipe = armed ? "armed" : "on";
      },
      onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
        const d = drag.current;
        if (!d || e.pointerId !== d.id) return;
        release();
        if (d.active && d.armed) onReply();
      },
      onPointerCancel: release,
    },
  };
}
