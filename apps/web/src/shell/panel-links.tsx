"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { cx } from "@big-brain/ui";

export interface PanelLinkItem {
  label: string;
  href: string;
  icon?: LucideIcon;
  /** Replaces the icon, such as a project's initial. */
  leading?: ReactNode;
  /** A neutral count on the right. */
  count?: number | null;
  /** Red words on the right, such as "5 late". */
  alert?: string;
  /** Nested links under this one (a project's sections). */
  children?: PanelLinkItem[];
}

function normalPath(path: string): string {
  return path.endsWith("/") ? path : `${path}/`;
}

/** How well `href` matches the current page: -1 for no match, else the number of query values it pins. */
function matchScore(href: string, pathname: string, params: URLSearchParams): number {
  const [path = "", query = ""] = href.split("?");
  if (normalPath(path) !== normalPath(pathname)) return -1;
  const wanted = new URLSearchParams(query);
  let score = 0;
  for (const [key, value] of wanted) {
    if (params.get(key) !== value) return -1;
    score += 1;
  }
  return score;
}

function flatten(items: PanelLinkItem[]): PanelLinkItem[] {
  return items.flatMap((item) => [item, ...flatten(item.children ?? [])]);
}

/** The href of the one link that marks where you are: the most specific match. */
export function useCurrentHref(items: PanelLinkItem[]): string | null {
  const pathname = usePathname() ?? "/";
  const params = useSearchParams();
  let best: { href: string; score: number } | null = null;
  for (const item of flatten(items)) {
    const score = matchScore(item.href, pathname, new URLSearchParams(params.toString()));
    if (score >= 0 && (!best || score > best.score)) best = { href: item.href, score };
  }
  return best?.href ?? null;
}

/** A labelled list of links in the context panel. */
export function PanelGroup({ label, items, current }: { label?: string; items: PanelLinkItem[]; current: string | null }) {
  const headingId = `panel-${(label ?? "").toLowerCase().replace(/\W+/g, "-")}`;
  if (items.length === 0) return null;
  return (
    <div className="bb-navgroup">
      {label ? (
        <h3 className="bb-navgroup__label" id={headingId}>
          {label}
        </h3>
      ) : null}
      <ul className="bb-navgroup__list" aria-labelledby={label ? headingId : undefined}>
        {items.map((item) => (
          <li key={item.href}>
            <PanelLink item={item} current={current} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function PanelLink({ item, current }: { item: PanelLinkItem; current: string | null }) {
  const Icon = item.icon;
  // A parent with its sections open leaves "current" to the section.
  const active = item.href === current && !item.children?.length;
  return (
    <>
      <Link href={item.href} className={cx("bb-nav", active && "is-active")} aria-current={active ? "page" : undefined}>
        {item.leading ?? (Icon ? <Icon className="bb-ico" aria-hidden /> : null)}
        <span className="bb-nav__label">{item.label}</span>
        {item.alert ? <span className="bb-nav__late">{item.alert}</span> : null}
        {item.count ? <span className="bb-nav__count">{item.count > 99 ? "99+" : item.count}</span> : null}
      </Link>
      {item.children && item.children.length > 0 ? (
        <ul className="bb-tree">
          {item.children.map((child) => (
            <li key={child.href}>
              <PanelLink item={child} current={current} />
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
