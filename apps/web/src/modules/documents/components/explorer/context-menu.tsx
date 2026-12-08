"use client";

import { Menu, type MenuEntry } from "@big-brain/ui";

export interface ContextPoint {
  x: number;
  y: number;
  items: MenuEntry[];
}

/** A right-click menu: the shared Menu, opened at the pointer by an invisible one-pixel trigger. */
export function ContextMenu({ point, onClose }: { point: ContextPoint | null; onClose: () => void }) {
  if (!point) return null;
  return (
    <Menu
      open
      label="Actions"
      items={point.items}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      trigger={<span aria-hidden style={{ position: "fixed", left: point.x, top: point.y, width: 1, height: 1, pointerEvents: "none" }} />}
    />
  );
}
