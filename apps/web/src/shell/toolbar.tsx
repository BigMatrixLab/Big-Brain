"use client";

import Link from "next/link";
import { ArrowLeft, Bell, ChevronRight, Search } from "lucide-react";
import { IconButton, RollingNumber } from "@big-brain/ui";
import { EntityFilterControl } from "./entity-filter";
import { HelpMenu, ProfileMenu } from "./menus";
import { usePageTitleState } from "./page-header";
import { useShell } from "./shell-context";
import { SidebarToggle } from "./sidebar";

/**
 * The top bar (StatusBar): sidebar toggle, page title, entity filter tabs,
 * search, notifications, help and, on phones, the profile. The date and
 * Dhaka time are in the sidebar.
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
    // 768px and up: search sits in the sidebar. Standard: the top of the page panel, and the
    // padding lines the toolbar up with the page (<main> uses md:px-8).
    <header className="group/toolbar bb-statusbar sticky top-0 z-30 gap-2 px-2 sm:gap-3 sm:px-4 md:gap-4 standard:md:px-8">
      <div className="flex min-w-0 flex-1 items-center gap-2 md:flex-initial">
        {/* Standard: pulled left by the button's own padding, so the icon starts on the page content's left edge. */}
        <span className="hidden md:inline-flex standard:md:-ml-2">
          <SidebarToggle />
        </span>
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

      <span className="bb-statusbar__spacer hidden md:block" />

      <div ref={setActionsSlot} data-slot="toolbar-actions" className="hidden items-center gap-2 empty:hidden md:flex" />

      <EntityFilterControl />

      {/* Search is in the sidebar from 768px; phones keep this button. */}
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
            <RollingNumber value={count > 99 ? "99+" : count} />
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
