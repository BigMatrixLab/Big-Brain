"use client";

import { Suspense, useCallback, useEffect, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { Kbd, cx } from "@big-brain/ui";
import { VoiceDock } from "@/modules/voice/components/voice-dock";
import { isCurrent, secondaryNav, type NavItem } from "@/shared/nav/routes";
import { usePageTitleState } from "./page-header";
import { ProjectsSection } from "./panel-projects";
import {
  DashboardSection,
  DocumentsSection,
  FinanceSection,
  HomeSection,
  LeaveSection,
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
  Leave: () => <LeaveSection />,
  Finance: () => <FinanceSection />,
  Documents: () => <DocumentsSection />,
  People: () => <PeopleSection />,
  Settings: () => <SettingsSection />,
};

const NARROW = "(max-width: 1023px)";
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function subscribeNarrow(notify: () => void) {
  const query = window.matchMedia(NARROW);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/** True below 1024px, where the panel is an overlay instead of a column. */
function useNarrow(): boolean {
  return useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW).matches, () => false);
}

/**
 * Standard's second navigation layer (768px and up): the entity scope, the open
 * module's name, search, the module's own sections and the week card. Hidden
 * when the sidebar is collapsed (the rail stays). Below 1024px it is not in
 * the layout: the toolbar's "Show navigation panel" button opens it over the
 * canvas (modal, with a scrim). FUI never shows it.
 */
export function ContextPanel({ nav }: { nav: NavItem[] }) {
  const pathname = usePathname() ?? "/";
  const [mode] = useSidebarMode();
  const { open, overlay, close } = useShell();
  const narrow = useNarrow();
  const ref = useRef<HTMLElement>(null);
  const asOverlay = narrow && overlay === "panel";
  const area = [...nav, ...secondaryNav].find((item) => isCurrent(item, pathname));
  const title = area?.label ?? "Big-Matrix Ops";

  const dismiss = useCallback(() => {
    close();
    document.getElementById("bb-panel-toggle")?.focus();
  }, [close]);

  // Moving to another page closes the overlay.
  const lastPath = useRef(pathname);
  useEffect(() => {
    if (lastPath.current === pathname) return;
    lastPath.current = pathname;
    if (asOverlay) dismiss();
  }, [pathname, asOverlay, dismiss]);

  // Opening puts focus inside; the first control is the scope switcher or search.
  useEffect(() => {
    if (!asOverlay) return;
    const panel = ref.current;
    if (panel) (panel.querySelector<HTMLElement>(FOCUSABLE) ?? panel).focus();
  }, [asOverlay]);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!asOverlay) return;
    if (event.key === "Escape") {
      event.stopPropagation();
      dismiss();
      return;
    }
    if (event.key !== "Tab" || !ref.current) return;
    const items = Array.from(ref.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length > 0);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      {asOverlay ? <div className="bb-ctxscrim fui:hidden" aria-hidden onClick={dismiss} /> : null}
      <aside
        ref={ref}
        id="bb-ctxpanel"
        aria-label={`${title} sections`}
        {...(asOverlay ? { role: "dialog", "aria-modal": true, tabIndex: -1 } : {})}
        onKeyDown={onKeyDown}
        // Tailwind utilities beat the theme's component layer, so the overlay drops `hidden`, `sticky` and `z-30`
        // and lets `.bb-ctxpanel.is-open` (shell.css) place it; otherwise the panel would stay display:none.
        className={cx(
          "bb-ctxpanel shrink-0 fui:hidden",
          asOverlay ? "is-open" : cx("sticky z-30 hidden", mode === "rail" ? "is-collapsed" : "lg:flex"),
        )}
      >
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
          {/* The inline panel holds the voice dock (V6); Chat has its own, and below 1024px the floating one shows. */}
          {pathname.startsWith("/chat") ? null : (
            <div className="bb-ctxpanel__dock hidden lg:block">
              <VoiceDock placement="panel" />
            </div>
          )}
          <WeekCard />
        </div>
      </aside>
    </>
  );
}

/** Chat portals its conversation list in here (chat-page.tsx). */
function ChatSlot() {
  const { setPanelSlot } = usePageTitleState();
  return <div ref={setPanelSlot} className="bb-ctxpanel__slot" />;
}
