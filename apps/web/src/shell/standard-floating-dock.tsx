"use client";

import { usePathname } from "next/navigation";
import { VoiceDock } from "@/modules/voice/components/voice-dock";
import { useSidebarMode } from "./sidebar";

/**
 * Standard's voice dock where the inline context panel is not showing: on
 * tablets (the panel is an overlay) and when the panel is folded. From 1024px
 * with the panel open the dock sits at its foot instead (context-panel.tsx);
 * Chat has its own. FUI's dock lives in its sidebar, so this is hidden there.
 */
export function StandardFloatingDock() {
  const pathname = usePathname() ?? "/";
  const [mode] = useSidebarMode();
  if (pathname.startsWith("/chat")) return null;
  return (
    <div className={mode === "rail" ? "hidden md:block fui:hidden" : "hidden md:block lg:hidden fui:hidden"}>
      <VoiceDock placement="floating" />
    </div>
  );
}
