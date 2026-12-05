import { useEffect, useRef, useState, type PointerEvent } from "react";

/**
 * Touch screens have no hover, so a tap on a message shows its tools (React,
 * Reply, Pin, More) until the next tap elsewhere. Taps on links and buttons
 * inside the message keep doing their own thing.
 */
export function useTouchReveal() {
  const ref = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const onPointerUp = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "touch" && event.pointerType !== "pen") return;
    if ((event.target as Element).closest("a, button, input, textarea, select, [role=menu]")) return;
    setOpen((current) => !current);
  };

  return { ref, open, onPointerUp };
}
