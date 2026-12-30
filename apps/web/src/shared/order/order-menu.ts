import { ArrowDown, ArrowUp, ArrowUpToLine } from "lucide-react";
import type { OrderMove } from "@big-brain/shared";
import type { MenuEntry } from "@big-brain/ui";

/** Move to top, up and down, for an item's menu: the same as dragging it, for phones and the keyboard. */
export function orderMenu(ids: readonly string[], id: string, onMove: (move: OrderMove) => void): MenuEntry[] {
  const first = ids[0] === id;
  const last = ids.at(-1) === id;
  return [
    { id: "order-top", label: "Move to top", icon: ArrowUpToLine, disabled: first, onSelect: () => onMove("top") },
    { id: "order-up", label: "Move up", icon: ArrowUp, disabled: first, onSelect: () => onMove("up") },
    { id: "order-down", label: "Move down", icon: ArrowDown, disabled: last, onSelect: () => onMove("down") },
  ];
}
