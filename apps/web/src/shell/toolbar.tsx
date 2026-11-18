"use client";

import Link from "next/link";
import { ArrowLeft, Bell, ChevronRight, Search } from "lucide-react";
import { IconButton, Kbd } from "@big-brain/ui";
import { DhakaClock } from "./dhaka-clock";
import { EntityFilterControl } from "./entity-filter";
import { HelpMenu, ProfileMenu } from "./menus";
import { usePageTitleState } from "./page-header";
import { useShell } from "./shell-context";

/**
 * The top bar (StatusBar): page title, Dhaka time, entity filter, search,
 * notifications, help and, on phones, the profile.
 */
export function Toolbar() {
  const { page, setActionsSlot } = usePageTitleState();
  const { open, unread } = useShell();
  const title = page?.title ?? "";
  const crumbs = page?.breadcrumbs ?? [];
  const parent = crumbs[crumbs.length - 1];
  const count = unread.notifications ?? 0;
  const bellLabel = count > 0 ? `Notifications, ${count} unread` : "Notifications";

  return (
    <header className="group/toolbar bb-statusbar sticky top-0 z-30 gap-2 px-2 sm:gap-3 sm:px-4 md:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-2 md:flex-initial">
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
          <nav aria-label="Breadcrumb" className="hidden min-w-0 md:block">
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
        <span className="bb-section min-w-0 truncate pl-2 text-[15px] md:pl-0" aria-hidden={!title}>
          {title}
        </span>
      </div>

      <span className="bb-statusbar__sep hidden xl:block group-has-[[data-slot=toolbar-actions]:not(:empty)]/toolbar:hidden 2xl:group-has-[[data-slot=toolbar-actions]:not(:empty)]/toolbar:block" aria-hidden />
      <span className="hidden xl:contents group-has-[[data-slot=toolbar-actions]:not(:empty)]/toolbar:hidden 2xl:group-has-[[data-slot=toolbar-actions]:not(:empty)]/toolbar:contents">
        <DhakaClock />
      </span>
      <span className="bb-statusbar__spacer hidden md:block" />

      <div ref={setActionsSlot} data-slot="toolbar-actions" className="hidden items-center gap-2 empty:hidden md:flex" />

      <EntityFilterControl />

      <button
        type="button"
        className="bb-btn bb-btn--secondary bb-btn--sm hidden gap-2 md:inline-flex"
        onClick={() => open("command")}
        aria-keyshortcuts="Control+K Meta+K /"
        aria-label="Search"
        title="Search (Ctrl K)"
      >
        <Search className="bb-ico" aria-hidden />
        <span className="hidden text-text-muted xl:inline">Search</span>
        <kbd className="ml-2 hidden items-center gap-0.5 font-[inherit] xl:inline-flex" aria-hidden>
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
