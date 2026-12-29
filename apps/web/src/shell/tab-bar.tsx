"use client";

import { useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ellipsis, FlaskConical, Lightbulb, Smartphone } from "lucide-react";
import { openMockPanel } from "@/dev/mock-panel";
import { api } from "@/shared/api/client";
import { cx, RollingNumber, useGlide } from "@big-brain/ui";
import { isCurrent, routes, secondaryNav, type NavItem } from "@/shared/nav/routes";
import { useShell } from "./shell-context";
import { Sheet } from "./sheet";
import { useNavCount } from "./sidebar";
import { getInstallPrompt } from "@/shared/pwa/install-prompt";
import { useInstallApp } from "@/shared/pwa/use-install-app";

/** Labels that get their own tab on phones, in order. The rest go under More. */
const TAB_LABELS = ["Home", "Projects", "Communications", "Settings"];

export function splitTabs(nav: NavItem[]): { tabs: NavItem[]; more: NavItem[] } {
  const all = [...nav, ...secondaryNav];
  const tabs = TAB_LABELS.map((label) => all.find((item) => item.label === label)).filter((item): item is NavItem => Boolean(item));
  const more = all.filter((item) => !TAB_LABELS.includes(item.label));
  return { tabs, more };
}

/** Bottom tab bar on phones (under 768px): Home, Projects, Chat, Settings and More. */
export function TabBar({ nav }: { nav: NavItem[] }) {
  const pathname = usePathname() ?? "/";
  const { overlay, open } = useShell();
  const { tabs, more } = splitTabs(nav);
  const moreCurrent = more.some((item) => isCurrent(item, pathname));
  const listRef = useRef<HTMLUListElement>(null);
  useGlide(listRef, ".bb-tabbar__item");

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-separator bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <ul ref={listRef} className="bb-tabbar m-0 grid list-none p-0" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }}>
        {tabs.map((item) => (
          <li key={item.label}>
            <Tab item={item} current={isCurrent(item, pathname)} />
          </li>
        ))}
        <li>
          <button
            type="button"
            className={tabClass(moreCurrent)}
            aria-haspopup="dialog"
            aria-expanded={overlay === "more"}
            aria-current={moreCurrent ? "page" : undefined}
            onClick={() => open("more")}
          >
            <Ellipsis className="bb-ico size-5" aria-hidden />
            <span className={labelClass}>More</span>
            {moreCurrent ? <span className="bb-sr">, current section</span> : null}
          </button>
        </li>
      </ul>
    </nav>
  );
}

const labelClass = "type-label max-w-full truncate px-1 fui:uppercase";

function tabClass(current: boolean): string {
  return cx(
    "bb-tabbar__item relative flex h-14 w-full cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent text-text-muted no-underline focus-visible:shadow-focus",
    current && "text-accent-text",
  );
}

function Tab({ item, current }: { item: NavItem; current: boolean }) {
  const count = useNavCount(item);
  const Icon = item.icon;
  return (
    <Link href={item.href} className={tabClass(current)} aria-current={current ? "page" : undefined}>
      <span className="relative">
        <Icon className="bb-ico size-5" aria-hidden />
        {count ? (
          <span className="bb-badge-count -top-1.5 -right-3" aria-hidden>
            <RollingNumber value={count > 99 ? "99+" : count} />
          </span>
        ) : null}
      </span>
      <span className={labelClass}>{item.shortLabel ?? item.label}</span>
      {count ? <span className="bb-sr">, {count} unread</span> : null}
    </Link>
  );
}

/** The "More" sheet: every page that has no tab, plus help links. */
export function MoreSheet({ nav }: { nav: NavItem[] }) {
  const pathname = usePathname() ?? "/";
  const { overlay, open, close } = useShell();
  const { more } = splitTabs(nav);
  const { installed, install } = useInstallApp();
  const listRef = useRef<HTMLDivElement>(null);
  useGlide(listRef, ".bb-nav", overlay === "more");

  return (
    <Sheet open={overlay === "more"} onClose={close} title="More" side="bottom">
      <div ref={listRef}>
      <ul className="m-0 flex list-none flex-col gap-0.5 p-2">
        {more.map((item) => (
          <li key={item.label}>
            <MoreLink item={item} current={isCurrent(item, pathname)} onNavigate={close} />
          </li>
        ))}
      </ul>
      <div className="mx-4 border-t border-separator" />
      <ul className="m-0 flex list-none flex-col gap-0.5 p-2">
        <li>
          {installed ? null : (
            <Link
              className="bb-nav"
              href={routes.installGuide}
              onClick={(e) => {
                close();
                // Android and desktop browsers install in one tap; iPhone follows the link to the guide.
                if (getInstallPrompt()) {
                  e.preventDefault();
                  void install();
                }
              }}
            >
              <Smartphone className="bb-ico" aria-hidden />
              Install app
            </Link>
          )}
        </li>
        <li>
          <button
            type="button"
            className="bb-nav w-full"
            onClick={() => {
              open("feedback");
            }}
          >
            <Lightbulb className="bb-ico" aria-hidden />
            Send feedback
          </button>
        </li>
        {api.mode === "mock" && (
          <li>
            <button
              type="button"
              className="bb-nav w-full"
              onClick={() => {
                close();
                openMockPanel();
              }}
            >
              <FlaskConical className="bb-ico" aria-hidden />
              Mock data panel
            </button>
          </li>
        )}
      </ul>
      </div>
    </Sheet>
  );
}

function MoreLink({ item, current, onNavigate }: { item: NavItem; current: boolean; onNavigate: () => void }) {
  const count = useNavCount(item);
  const Icon = item.icon;
  return (
    <Link href={item.href} className={cx("bb-nav", current && "is-active")} aria-current={current ? "page" : undefined} onClick={onNavigate}>
      <Icon className="bb-ico" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {count ? (
        <span className="bb-nav__count">
          <RollingNumber value={count > 99 ? "99+" : count} />
          <span className="bb-sr"> unread</span>
        </span>
      ) : null}
    </Link>
  );
}
