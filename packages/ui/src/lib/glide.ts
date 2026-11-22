import { useEffect, type RefObject } from "react";

/** The selected item in a group: pressed, selected, current page, a checked radio, or `.is-active`. */
const ACTIVE = '[aria-pressed="true"], [aria-selected="true"], [aria-current="page"], [role="menuitemradio"][aria-checked="true"], .is-active';

/**
 * A highlight that slides between the items of a group instead of jumping:
 * one glide follows the selected item, a second follows the pointer (and
 * keyboard focus) and fades out when it leaves. The glides are spans the
 * hook adds to the container; the theme CSS draws them (`.bb-glide`) and
 * clears the items' own hover and selected fills under `[data-glide]`.
 */
export function useGlide(ref: RefObject<HTMLElement | null>, items: string, enabled = true): void {
  useEffect(() => {
    const box = ref.current;
    if (!box || !enabled || typeof ResizeObserver === "undefined") return;

    const make = (kind: string) => {
      const span = document.createElement("span");
      span.className = `bb-glide bb-glide--${kind}`;
      span.setAttribute("aria-hidden", "true");
      return span;
    };
    const active = make("active");
    const hover = make("hover");
    // First in the container, so the items (positioned, later in order) paint
    // over them; the hover glide sits under the selected one.
    box.prepend(hover, active);
    box.setAttribute("data-glide", "");

    const place = (glide: HTMLElement, el: HTMLElement | null) => {
      if (!el || !el.isConnected) {
        glide.style.opacity = "0";
        return;
      }
      // A hidden glide jumps to the item and fades in; a shown one slides.
      const jump = glide.style.opacity !== "1";
      if (jump) glide.style.transition = "none";
      const outer = box.getBoundingClientRect();
      const inner = el.getBoundingClientRect();
      const x = inner.left - outer.left - box.clientLeft + box.scrollLeft;
      const y = inner.top - outer.top - box.clientTop + box.scrollTop;
      glide.style.transform = `translate(${x}px, ${y}px)`;
      glide.style.width = `${inner.width}px`;
      glide.style.height = `${inner.height}px`;
      if (jump) {
        void glide.offsetWidth;
        glide.style.transition = "";
      }
      glide.style.opacity = "1";
    };

    const itemOf = (target: EventTarget | null): HTMLElement | null => {
      const el = target instanceof Element ? target.closest<HTMLElement>(items) : null;
      if (!el || !box.contains(el) || el.matches(':disabled, [aria-disabled="true"]')) return null;
      return el;
    };
    const selected = () => Array.from(box.querySelectorAll<HTMLElement>(items)).find((el) => el.matches(ACTIVE)) ?? null;

    let hovered: HTMLElement | null = null;
    const sync = () => {
      place(active, selected());
      // A listbox marks its keyboard-active option; the hover glide follows it.
      const marked = box.querySelector<HTMLElement>("[data-glide-hover]");
      if (marked) hovered = marked;
      if (hovered) place(hover, hovered);
    };
    sync();
    // Place first, then turn the motion on, so nothing flies in from the corner.
    const ready = requestAnimationFrame(() => box.setAttribute("data-glide-ready", ""));

    const onOver = (event: PointerEvent) => {
      const el = itemOf(event.target);
      if (!el || el === hovered) return;
      hovered = el;
      place(hover, el);
    };
    const onLeave = () => {
      hovered = null;
      hover.style.opacity = "0";
    };
    const onFocus = (event: FocusEvent) => {
      const el = itemOf(event.target);
      if (el && el.matches(":focus-visible")) {
        hovered = el;
        place(hover, el);
      }
    };
    const onBlur = (event: FocusEvent) => {
      if (!(event.relatedTarget instanceof Node) || !box.contains(event.relatedTarget)) onLeave();
    };
    box.addEventListener("pointerover", onOver);
    box.addEventListener("pointerleave", onLeave);
    box.addEventListener("focusin", onFocus);
    box.addEventListener("focusout", onBlur);

    const mutations = new MutationObserver(sync);
    mutations.observe(box, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-pressed", "aria-selected", "aria-current", "aria-checked", "class", "data-glide-hover"],
    });
    const sizes = new ResizeObserver(sync);
    sizes.observe(box);
    box.querySelectorAll(items).forEach((el) => sizes.observe(el));

    return () => {
      cancelAnimationFrame(ready);
      box.removeEventListener("pointerover", onOver);
      box.removeEventListener("pointerleave", onLeave);
      box.removeEventListener("focusin", onFocus);
      box.removeEventListener("focusout", onBlur);
      mutations.disconnect();
      sizes.disconnect();
      active.remove();
      hover.remove();
      box.removeAttribute("data-glide");
      box.removeAttribute("data-glide-ready");
    };
  }, [ref, items, enabled]);
}
