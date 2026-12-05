"use client";

import Link from "next/link";
import { ArrowLeft, Bell, ChevronRight, Search } from "lucide-react";
import { IconButton, Kbd, cx } from "@big-brain/ui";
import { EntityFilterControl } from "./entity-filter";
import { HelpMenu, ProfileMenu } from "./menus";
import { usePageTitleState } from "./page-header";
import { PanelToggle } from "./panel-toggle";
import { useShell } from "./shell-context";
import { SidebarToggle } from "./sidebar";
import { ToolbarCrumbs } from "./toolbar-crumbs";
import { useScrolled } from "./use-scrolled";

/**
 * The top bar (StatusBar): sidebar toggle, page title, entity filter tabs,
 * search, notifications, help and, on phones, the profile. The date and
 * Dhaka time are in the sidebar. In Standard on 768px and up, the trail is
 * chips, and the entity filter and search live in the context panel instead.
 */
export function Toolbar() {
  const { page, setActionsSlot } = usePageTitleState();
  const { open, unread } = useShell();
  const title = page?.title ?? "";
  const crumbs = page?.breadcrumbs ?? [];
  const parent = crumbs[crumbs.length - 1];
  const count = unread.notifications ?? 0;
  const bellLabel = count > 0 ? `Notifications, ${count} unread` : "Notifications";
  // Standard keeps the toolbar clear at rest and turns it to glass once the page scrolls under it.
  const scrolled = useScrolled();

  return (
    <header className={cx("group/toolbar bb-statusbar sticky top-0 z-30 gap-2 px-2 sm:gap-3 sm:px-4 md:gap-4", scrolled && "is-scrolled")}>
      <div className="flex min-w-0 flex-1 items-center gap-2 md:flex-initial">
        <span className="hidden md:inline-flex standard:max-lg:hidden">
          <SidebarToggle />
        </span>
        <PanelToggle />
        {parent ? (
          <Link
            href={parent.href}
            className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm md:hidden"
            aria-label={`Back to ${parent.label}`}
            title={`Back to ${parent.label}`}
          >
            <ArrowLeft className="bb-ico" aria-hidden />
          </Link>
        ) : null}
        {crumbs.length > 0 ? (
          <nav aria-label="Breadcrumb" className="hidden min-w-0 md:block standard:hidden">
            <ol className="bb-crumbs m-0 flex list-none items-center gap-2 p-0">
              {crumbs.map((crumb) => (
                <li key={crumb.href} className="flex min-w-0 items-center gap-2">
                  <Link href={crumb.href} className="truncate text-text-muted">
                    {crumb.label}
                  </Link>
                  <ChevronRight className="bb-ico" aria-hidden />
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
        <span className="bb-section min-w-0 truncate pl-2 text-[15px] md:pl-0 standard:md:hidden" aria-hidden={!title}>
          {title}
        </span>
        <ToolbarCrumbs title={title} crumbs={crumbs} />
      </div>

      <span className="bb-statusbar__spacer hidden md:block" />

      <div ref={setActionsSlot} data-slot="toolbar-actions" className="hidden items-center gap-2 empty:hidden md:flex" />

      <EntityFilterControl className="standard:md:hidden" />

      <button
        type="button"
        className="bb-btn bb-btn--secondary bb-btn--sm hidden h-8 min-h-8 justify-start gap-2 md:inline-flex md:w-44 lg:w-64 xl:w-72 standard:md:hidden"
        onClick={() => open("command")}
        aria-keyshortcuts="Control+K Meta+K /"
        aria-label="Search"
        title="Search (Ctrl K)"
      >
        <Search className="bb-ico" aria-hidden />
        <span className="text-text-muted">Search</span>
        <kbd className="ml-auto hidden items-center gap-0.5 font-[inherit] lg:inline-flex" aria-hidden>
          <Kbd>Mod</Kbd>
          <Kbd>K</Kbd>
        </kbd>
      </button>
      <span className="md:hidden">
        <IconButton label="Search" icon={Search} onClick={() => open("command")} />
      </span>

      <span className="relative inline-flex">
        <IconButton
          label={bellLabel}
          icon={Bell}
          aria-haspopup="dialog"
          onClick={() => open("notifications")}
        />
        {count > 0 ? (
          <span className="bb-badge-count pointer-events-none" aria-hidden>
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </span>

      <span className="hidden md:inline-flex">
        <HelpMenu />
      </span>

      <span className="md:hidden">
        <ProfileMenu variant="compact" />
      </span>
    </header>
  );
}
