"use client";

import { Suspense, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { Kbd } from "@big-brain/ui";
import { VoiceDock } from "@/modules/voice/components/voice-dock";
import { isCurrent, secondaryNav, type NavItem } from "@/shared/nav/routes";
import { usePageTitleState } from "./page-header";
import { ProjectsSection } from "./panel-projects";
import {
  DashboardSection,
  FinanceSection,
  HomeSection,
  LogBookSection,
  MeetingsSection,
  PeopleSection,
  SettingsSection,
} from "./panel-sections";
import { ScopeSwitcher } from "./scope-switcher";
import { useShell } from "./shell-context";
import { useSidebarMode } from "./sidebar";
import { WeekCard } from "./week-card";

const SECTIONS: Record<string, () => ReactNode> = {
  Home: () => <HomeSection />,
  Dashboard: () => <DashboardSection />,
  Projects: () => <ProjectsSection />,
  Meetings: () => <MeetingsSection />,
  "Log Book": () => <LogBookSection />,
  Finance: () => <FinanceSection />,
  People: () => <PeopleSection />,
  Settings: () => <SettingsSection />,
};

/**
 * Standard's second navigation layer (768px and up): the entity scope, the open
 * module's name, search, the module's own sections and the week card. Hidden
 * when the sidebar is collapsed (the rail stays). FUI never shows it.
 */
export function ContextPanel({ nav }: { nav: NavItem[] }) {
  const pathname = usePathname() ?? "/";
  const [mode] = useSidebarMode();
  const { open } = useShell();
  if (mode === "rail") return <VoiceDock placement="floating" />;
  const area = [...nav, ...secondaryNav].find((item) => isCurrent(item, pathname));
  const title = area?.label ?? "Big Brain";

  return (
    <aside aria-label={`${title} sections`} className="bb-ctxpanel sticky z-30 hidden shrink-0 md:flex fui:hidden">
      <div className="bb-ctxpanel__top">
        <ScopeSwitcher />
        <div className="bb-ctxpanel__title">
          <h2>{title}</h2>
        </div>
        <button type="button" className="bb-cmd" onClick={() => open("command")} aria-keyshortcuts="Control+K Meta+K /">
          <Search className="bb-ico" aria-hidden />
          <span>Search or jump to</span>
          <kbd className="bb-cmd__keys" aria-hidden>
            <Kbd>Mod</Kbd>
            <Kbd>K</Kbd>
          </kbd>
        </button>
      </div>
      <div className="bb-ctxpanel__body">
        {area?.label === "Chat" ? (
          <ChatSlot />
        ) : (
          <Suspense fallback={null}>{area ? SECTIONS[area.label]?.() : null}</Suspense>
        )}
      </div>
      <div className="bb-ctxpanel__end">
        <VoiceDock placement="panel" />
        <WeekCard />
      </div>
    </aside>
  );
}

/** Chat portals its conversation list in here (chat-page.tsx). */
function ChatSlot() {
  const { setPanelSlot } = usePageTitleState();
  return <div ref={setPanelSlot} className="bb-ctxpanel__slot" />;
}
