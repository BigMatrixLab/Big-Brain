/** Popover placement for Menu: below the trigger, flipped above when there is no room. */

export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface PopoverPlacement {
  top: number;
  left: number;
  side: "bottom" | "top";
  /** Height the popover may use before it must scroll. */
  maxHeight: number;
}

export interface PlaceOptions {
  /** Line up the popover's start or end edge with the trigger's. */
  align?: "start" | "end";
  /** Gap between trigger and popover. */
  offset?: number;
  /** Space kept free at the viewport edges. */
  margin?: number;
}

/**
 * Places a popover of `size` next to `trigger` inside a `viewport` of the given
 * size. Opens below unless it does not fit there and there is more room above.
 * Horizontal position is clamped so the popover stays on screen.
 */
export function placePopover(
  trigger: Box,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  { align = "start", offset = 6, margin = 8 }: PlaceOptions = {},
): PopoverPlacement {
  const below = viewport.height - (trigger.top + trigger.height) - offset - margin;
  const above = trigger.top - offset - margin;
  const side = size.height > below && above > below ? "top" : "bottom";
  const room = Math.max(0, side === "bottom" ? below : above);
  const height = Math.min(size.height, room);
  const top = side === "bottom" ? trigger.top + trigger.height + offset : trigger.top - offset - height;

  const wanted = align === "start" ? trigger.left : trigger.left + trigger.width - size.width;
  const maxLeft = viewport.width - margin - size.width;
  const left = Math.max(margin, Math.min(wanted, maxLeft));

  return { top, left, side, maxHeight: room };
}
