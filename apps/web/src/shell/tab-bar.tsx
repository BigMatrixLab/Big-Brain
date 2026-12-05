"use client";

import { useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ellipsis, FlaskConical, Mail, Smartphone } from "lucide-react";
import { openMockPanel } from "@/dev/mock-panel";
import { api } from "@/shared/api/client";
import { cx, useGlide } from "@big-brain/ui";
import { isCurrent, routes, secondaryNav, type NavItem } from "@/shared/nav/routes";
import { FEEDBACK_MAILTO } from "./menus";
import { useShell } from "./shell-context";
import { Sheet } from "./sheet";
import { useNavCount } from "./sidebar";

/** Labels that get their own tab on phones, in order. The rest go under More. */
const TAB_LABELS = ["Home", "Projects", "Chat", "Log Book"];

export function splitTabs(nav: NavItem[]): { tabs: NavItem[]; more: NavItem[] } {
  const tabs = TAB_LABELS.map((label) => nav.find((item) => item.label === label)).filter((item): item is NavItem => Boolean(item));
  const more = [...nav.filter((item) => !TAB_LABELS.includes(item.label)), ...secondaryNav];
  return { tabs, more };
}

/**
 * Bottom tab bar on phones (under 768px): Home, Projects, Chat, Log Book and More.
 * FUI keeps the full-width bar; Standard shows the floating ink pill instead.
 */
export function TabBar({ nav }: { nav: NavItem[] }) {
  return (
    <>
      <EdgeTabBar nav={nav} />
      <PillTabBar nav={nav} />
    </>
  );
}

function EdgeTabBar({ nav }: { nav: NavItem[] }) {
  const pathname = usePathname() ?? "/";
  const { overlay, open } = useShell();
  const { tabs, more } = splitTabs(nav);
  const moreCurrent = more.some((item) => isCurrent(item, pathname));
  const listRef = useRef<HTMLUListElement>(null);
  useGlide(listRef, ".bb-tabbar__item");

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-separator bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden standard:hidden"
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
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </span>
      <span className={labelClass}>{item.label}</span>
      {count ? <span className="bb-sr">, {count} unread</span> : null}
    </Link>
  );
}

/**
 * Standard's phone tab bar: an ink pill floating over the page. The open tab
 * opens into a paper capsule with its name; the others are 48px icons.
 */
function PillTabBar({ nav }: { nav: NavItem[] }) {
  const pathname = usePathname() ?? "/";
  const { overlay, open } = useShell();
  const { tabs, more } = splitTabs(nav);
  const moreCurrent = more.some((item) => isCurrent(item, pathname));

  return (
    <nav aria-label="Main" className="bb-tabbar fixed z-40 md:hidden fui:hidden">
      <ul className="bb-tabbar__list">
        {tabs.map((item) => (
          <li key={item.label}>
            <PillTab item={item} current={isCurrent(item, pathname)} />
          </li>
        ))}
        <li>
          <button
            type="button"
            className="bb-tabbar__tab"
            aria-haspopup="dialog"
            aria-expanded={overlay === "more"}
            aria-current={moreCurrent ? "page" : undefined}
            aria-label={moreCurrent ? "More, current section" : "More"}
            onClick={() => open("more")}
          >
            <Ellipsis className="bb-ico" aria-hidden />
            <span className="bb-tabbar__label" aria-hidden>
              More
            </span>
          </button>
        </li>
      </ul>
    </nav>
  );
}

function PillTab({ item, current }: { item: NavItem; current: boolean }) {
  const count = useNavCount(item);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      className="bb-tabbar__tab"
      aria-current={current ? "page" : undefined}
      aria-label={count ? `${item.label}, ${count} unread` : item.label}
    >
      <Icon className="bb-ico" aria-hidden />
      <span className="bb-tabbar__label" aria-hidden>
        {item.label}
      </span>
      {count ? (
        <b className="bb-tabbar__badge" aria-hidden>
          {count > 99 ? "99+" : count}
        </b>
      ) : null}
    </Link>
  );
}

/** The "More" sheet: every page that has no tab, plus help links. */
export function MoreSheet({ nav }: { nav: NavItem[] }) {
  const pathname = usePathname() ?? "/";
  const { overlay, close } = useShell();
  const { more } = splitTabs(nav);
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
          <Link className="bb-nav" href={routes.installGuide} onClick={close}>
            <Smartphone className="bb-ico" aria-hidden />
            Install on iPhone
          </Link>
        </li>
        <li>
          <a className="bb-nav" href={FEEDBACK_MAILTO}>
            <Mail className="bb-ico" aria-hidden />
            Send feedback
          </a>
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
          {count > 99 ? "99+" : count}
          <span className="bb-sr"> unread</span>
        </span>
      ) : null}
    </Link>
  );
}
