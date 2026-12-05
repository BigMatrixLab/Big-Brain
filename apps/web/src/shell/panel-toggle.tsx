"use client";

import { PanelLeft } from "lucide-react";
import { IconButton } from "@big-brain/ui";
import { useShell } from "./shell-context";

/**
 * Standard on tablets (768px to 1023px): opens the context panel as an overlay
 * beside the rail. From 1024px the panel is inline and the sidebar toggle folds
 * it instead. FUI never shows this.
 */
export function PanelToggle() {
  const { overlay, open, close } = useShell();
  const expanded = overlay === "panel";
  return (
    <span className="hidden md:inline-flex lg:hidden fui:hidden">
      <IconButton
        id="bb-panel-toggle"
        label="Show navigation panel"
        icon={PanelLeft}
        className="size-11"
        aria-controls="bb-ctxpanel"
        aria-haspopup="dialog"
        aria-expanded={expanded}
        onClick={() => (expanded ? close() : open("panel"))}
      />
    </span>
  );
}
