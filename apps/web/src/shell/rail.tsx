"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "@big-brain/ui";
import { isCurrent, secondaryNav, type NavItem } from "@/shared/nav/routes";
import { ProfileMenu } from "./menus";
import { useNavData } from "./nav-data";
import { RailTip, useNavCount } from "./sidebar";

/** Company modules sit under a hairline, after the everyday ones. */
const COMPANY = ["Finance", "Fund tracker", "Documents", "People", "Audit log"];

/**
 * Standard's main navigation on tablets and desktops (768px and up): an ink
 * rail of module icons with counts, Notifications, Settings and the profile at
 * the foot. It stays when the context panel is collapsed. FUI keeps `Sidebar`.
 */
export function Rail({ nav }: { nav: NavItem[] }) {
  const pathname = usePathname() ?? "/";
  const work = nav.filter((item) => !COMPANY.includes(item.label));
  const company = nav.filter((item) => COMPANY.includes(item.label));
  const link = (item: NavItem) => <RailLink key={item.label} item={item} current={isCurrent(item, pathname)} />;

  return (
    <nav aria-label="Main" className="bb-rail sticky z-40 hidden shrink-0 md:flex fui:hidden">
      <Link href="/" className="bb-rail__logo" aria-label="Big-Matrix Ops">
        <span aria-hidden className="bb-logo" />
      </Link>
      <div className="bb-rail__list">
        {work.map(link)}
        {company.length > 0 ? <span className="bb-rail__sep" aria-hidden /> : null}
        {company.map(link)}
      </div>
      <div className="bb-rail__end">
        {secondaryNav.map(link)}
        <ProfileMenu variant="compact" align="start" className="bb-rail__avatar" />
      </div>
    </nav>
  );
}

function RailLink({ item, current }: { item: NavItem; current: boolean }) {
  const count = useNavCount(item);
  const { log } = useNavData();
  const Icon = item.icon;
  const countText = count ? (count > 99 ? "99+" : String(count)) : null;
  // A dot on Log Book while this week is still open for the person.
  const logDue = item.label === "Log Book" && log !== null && log.state !== "submitted";
  const extra = count ? `, ${count} unread` : logDue ? ", this week not submitted" : "";

  return (
    <RailTip label={item.label}>
      <Link
        href={item.href}
        className={cx("bb-rail__item", current && "is-active")}
        aria-current={current ? "page" : undefined}
        aria-label={`${item.label}${extra}`}
      >
        <Icon className="bb-ico" aria-hidden />
        {countText ? (
          <span className="bb-rail__count" aria-hidden>
            {countText}
          </span>
        ) : logDue ? (
          <span className="bb-rail__dot" aria-hidden />
        ) : null}
      </Link>
    </RailTip>
  );
}
