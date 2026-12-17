"use client";

import { Fragment, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lightbulb, PanelLeft, Search } from "lucide-react";
import { cx, IconButton, Kbd, RollingNumber, useGlide } from "@big-brain/ui";
import { isCurrent, secondaryNav, type NavItem } from "@/shared/nav/routes";
import { SidebarClock } from "./dhaka-clock";
import { ProfileMenu } from "./menus";
import { useShell } from "./shell-context";
import { SHELL_KEYS, useStoredValue } from "./storage";
import { VoiceDock } from "@/modules/voice/components/voice-dock";

export type SidebarMode = "full" | "rail";

function parseSidebarMode(raw: string | null): SidebarMode {
  return raw === "rail" ? "rail" : "full";
}

/** The sidebar's full or rail state, remembered in this browser. */
export function useSidebarMode(): [SidebarMode, (mode: SidebarMode) => void] {
  return useStoredValue<SidebarMode>(SHELL_KEYS.sidebar, parseSidebarMode, "full");
}

/** Unread count for a nav item, if it has one. */
export function useNavCount(item: NavItem): number | null {
  const { unread } = useShell();
  if (item.label === "Communications") return unread.chat;
  if (item.label === "Notifications") return unread.notifications;
  if (item.label === "Approvals") return unread.approvals;
  return null;
}

/** The line under the product name in the sidebar. */
const SLOGAN = "Mission control for work";

/**
 * The Big-Matrix Ops logo (brand/logo/big-brain-logo.png, exported to
 * public/brand/logo.png), drawn in the person's accent colour by the theme
 * CSS (.bb-logo).
 */
export function BrandMark() {
  return <span aria-hidden className="bb-logo h-[26px] w-6 shrink-0" />;
}

/** Folds the sidebar to a rail and back. Lives at the start of the toolbar. */
export function SidebarToggle() {
  const [mode, setMode] = useSidebarMode();
  const rail = mode === "rail";
  return (
    <IconButton
      label={rail ? "Expand sidebar" : "Collapse sidebar"}
      icon={PanelLeft}
      size="sm"
      aria-controls="bb-sidebar"
      aria-expanded={!rail}
      onClick={() => setMode(rail ? "full" : "rail")}
    />
  );
}

/** Main navigation for tablets and desktops (768px and up). Phones get the tab bar. */
export function Sidebar({ nav }: { nav: NavItem[] }) {
  const pathname = usePathname() ?? "/";
  const [mode] = useSidebarMode();
  const rail = mode === "rail";
  // The current page's fill and the hover fill slide between links.
  const listRef = useRef<HTMLDivElement>(null);
  useGlide(listRef, ".bb-nav");
  const items = [...nav, ...secondaryNav];

  return (
    <nav
      id="bb-sidebar"
      aria-label="Main"
      className={cx(
        "bb-sidebar sticky top-0 z-40 hidden h-dvh min-h-0 shrink-0 md:flex",
        rail && "bb-sidebar--rail",
      )}
    >
      <div className={cx("flex items-center gap-2", rail ? "flex-col pb-3" : "pr-1 pb-3")}>
        <Link
          href="/"
          className={cx(
            "bb-sidebar__brand min-w-0 flex-1 rounded-control p-0 text-text no-underline focus-visible:shadow-focus",
            // Standard: the logo tile starts on the search field's left edge.
            rail ? "justify-center" : "pl-2.5 standard:pl-0",
          )}
          aria-label={rail ? "Big-Matrix Ops, Home" : undefined}
        >
          {/* Standard puts the logo on an ink tile; FUI drops the wrapper box (display: contents). */}
          <span className="bb-brandtile fui:contents" aria-hidden>
            <BrandMark />
          </span>
          {rail ? null : (
            <span className="flex min-w-0 flex-col leading-tight">
              <span>Big-Matrix Ops</span>
              <span className="bb-muted truncate text-[12px] font-normal tracking-normal normal-case">{SLOGAN}</span>
            </span>
          )}
        </Link>
      </div>

      {/* Search lives in the sidebar in both themes (Ctrl K and / open it too). */}
      <SidebarSearch rail={rail} />

      {/* The rail list spans the sidebar exactly, so its icons sit on the same centre line as the logo. */}
      <div ref={listRef} className={cx("flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain", rail ? "w-full items-center [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "-mx-1 px-1")}>
        {/* Notifications and Settings follow straight after the main items. Each section has a label
            (Workspace, Operations, Admin, Account); in the rail only its dividing line shows. */}
        <ul className={cx("m-0 flex list-none flex-col gap-0.5 p-0", rail && "items-center")}>
          {items.map((item, i) => (
            <Fragment key={item.label}>
              {item.section && item.section !== items[i - 1]?.section ? (
                <li className="bb-navsec">
                  <span>{item.section}</span>
                </li>
              ) : null}
              <li>
                <SidebarLink item={item} rail={rail} current={isCurrent(item, pathname)} />
              </li>
            </Fragment>
          ))}
          {/* Feedback is for every role: the last item of the Account group, after Settings. */}
          <li>
            <SidebarFeedback rail={rail} />
          </li>
        </ul>
      </div>

      {/* Chat shows the dock at the foot of its channel column instead (approved voice.html, V6). */}
      {pathname.startsWith("/chat") ? null : rail ? <VoiceDock placement="floating" /> : <VoiceDock placement="sidebar" />}

      <SidebarClock compact={rail} className="mt-2" />

      <div className={cx("pt-2", rail && "flex justify-center")}>
        <ProfileMenu variant={rail ? "compact" : "full"} />
      </div>
    </nav>
  );
}

/** Opens the command menu, like Ctrl K. An icon with a tooltip in the rail. */
function SidebarSearch({ rail }: { rail: boolean }) {
  const { open } = useShell();
  const button = (
    <button
      type="button"
      className="bb-cmd bb-sidebar__cmd"
      onClick={() => open("command")}
      aria-keyshortcuts="Control+K Meta+K /"
      aria-label="Search"
      title={rail ? undefined : "Search (Ctrl K)"}
    >
      <Search className="bb-ico" aria-hidden />
      <span className="bb-sidebar__cmdlabel">Search</span>
      <kbd className="bb-cmd__keys" aria-hidden>
        <Kbd>Mod</Kbd>
        <Kbd>K</Kbd>
      </kbd>
    </button>
  );
  return rail ? <RailTip label="Search">{button}</RailTip> : button;
}

function SidebarFeedback({ rail }: { rail: boolean }) {
  const { open } = useShell();
  const button = (
    <button
      type="button"
      className={cx("bb-nav w-full border-0 bg-transparent text-left", rail && "relative")}
      onClick={() => open("feedback")}
      aria-label={rail ? "Send feedback" : undefined}
    >
      <span className="bb-navtile" aria-hidden>
        <Lightbulb className="bb-ico" aria-hidden />
      </span>
      {rail ? null : <span className="min-w-0 flex-1 truncate">Send feedback</span>}
    </button>
  );
  return rail ? <RailTip label="Send feedback">{button}</RailTip> : button;
}

function SidebarLink({ item, rail, current }: { item: NavItem; rail: boolean; current: boolean }) {
  const count = useNavCount(item);
  const Icon = item.icon;
  const countText = count ? (count > 99 ? "99+" : String(count)) : null;
  const countWord = item.label === "Approvals" ? "waiting" : "unread";
  const srCount = count ? `, ${count} ${countWord}` : "";

  const link = (
    <Link
      href={item.href}
      className={cx("bb-nav", current && "is-active", rail && "relative")}
      aria-current={current ? "page" : undefined}
      aria-label={rail ? `${item.label}${srCount}` : undefined}
    >
      {/* The icon on a small tile, like the Settings section list. */}
      <span className="bb-navtile" aria-hidden>
        <Icon className="bb-ico" aria-hidden />
      </span>
      {rail ? (
        countText ? (
          <span className="bb-badge-count top-0 right-0" aria-hidden>
            <RollingNumber value={countText} />
          </span>
        ) : null
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {countText ? (
            <span className="bb-nav__count">
              <RollingNumber value={countText} />
              <span className="bb-sr"> {countWord}</span>
            </span>
          ) : null}
        </>
      )}
    </Link>
  );

  return rail ? <RailTip label={item.label}>{link}</RailTip> : link;
}

/**
 * Tooltip to the right of a rail item, on hover and on keyboard focus. Fixed
 * positioning, so the scrolling nav list does not clip it.
 */
function RailTip({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  const show = () => {
    const rect = ref.current?.getBoundingClientRect();
    if (rect) setAt({ top: rect.top + rect.height / 2, left: rect.right + 10 });
  };
  const hide = () => setAt(null);
  return (
    <span
      ref={ref}
      className="relative flex justify-center"
      onPointerEnter={(e) => e.pointerType !== "touch" && show()}
      onPointerLeave={hide}
      onFocus={(e) => {
        let keyboard = true;
        try {
          keyboard = (e.target as Element).matches(":focus-visible");
        } catch {
          // Older browsers: show on any focus.
        }
        if (keyboard) show();
      }}
      onBlur={hide}
      onKeyDown={(e) => e.key === "Escape" && hide()}
    >
      {children}
      {at ? (
        <span
          aria-hidden
          className="bb-tooltip pointer-events-none fixed z-50 w-max -translate-y-1/2 before:hidden"
          style={{ top: at.top, left: at.left }}
        >
          {label}
        </span>
      ) : null}
    </span>
  );
}
