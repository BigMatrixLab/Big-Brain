"use client";

import type { AnchorHTMLAttributes, ComponentType } from "react";
import { ChevronRight, Ellipsis, House } from "lucide-react";
import { cx } from "../lib/cx";
import { Menu } from "./menu";

export interface Crumb {
  label: string;
  /** Omit on the last crumb: the current page is not a link. */
  href?: string;
}

type LinkComponent = ComponentType<AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

export interface BreadcrumbsProps {
  /** From the top level down to the current page (last). */
  items: Crumb[];
  /** Starts the trail with a home icon linking here. */
  homeHref?: string;
  homeLabel?: string;
  /** Link component, such as Next's `Link`. Defaults to a plain anchor. */
  linkAs?: LinkComponent | "a";
  /** Opens a hidden level picked from the ellipsis menu. Defaults to a full page load. */
  onNavigate?: (href: string) => void;
  /** Trails longer than this hide their middle behind an ellipsis menu. */
  maxItems?: number;
  className?: string;
}

/** A chevron in FUI, a slash between chips in Standard. */
function Separator() {
  return (
    <>
      <ChevronRight className="bb-ico standard:hidden" aria-hidden />
      <span className="bb-crumbs__slash fui:hidden" aria-hidden>
        /
      </span>
    </>
  );
}

/** Where a page sits, with a way up. Spec: design/components/standard/Breadcrumbs. */
export function Breadcrumbs({
  items,
  homeHref,
  homeLabel = "Home",
  linkAs: LinkTag = "a",
  onNavigate,
  maxItems = 4,
  className,
}: BreadcrumbsProps) {
  const collapse = items.length > maxItems;
  // Keep the first level and the last two; the rest go in the menu.
  const head = collapse ? items.slice(0, 1) : items;
  const hidden = collapse ? items.slice(1, -2) : [];
  const tail = collapse ? items.slice(-2) : [];
  const navigate = onNavigate ?? ((href: string) => window.location.assign(href));

  const renderCrumb = (crumb: Crumb, isLast: boolean) =>
    isLast || !crumb.href ? (
      <span aria-current={isLast ? "page" : undefined} className="bb-crumb min-w-0 truncate">
        {crumb.label}
      </span>
    ) : (
      <LinkTag href={crumb.href} className="bb-crumb min-w-0">
        <span className="truncate">{crumb.label}</span>
      </LinkTag>
    );

  const crumbs = [...head, ...tail];
  return (
    <nav aria-label="Breadcrumb" className={cx("bb-breadcrumbs", className)}>
      <ol className="bb-crumbs min-w-0 flex-wrap">
        {homeHref ? (
          <li className="flex items-center gap-2 standard:gap-0.5">
            <LinkTag href={homeHref} className="bb-crumb bb-crumb--home">
              <House className="bb-ico" aria-hidden />
              <span className="bb-sr">{homeLabel}</span>
            </LinkTag>
          </li>
        ) : null}
        {crumbs.map((crumb, i) => {
          const showSep = Boolean(homeHref) || i > 0;
          return (
            <li key={`${i}-${crumb.label}`} className="flex min-w-0 items-center gap-2 standard:gap-0.5">
              {showSep ? <Separator /> : null}
              {renderCrumb(crumb, i === crumbs.length - 1)}
              {collapse && i === 0 ? (
                <>
                  <Separator />
                  <Menu
                    label="Hidden levels"
                    items={hidden.map((c, j) => ({
                      id: `hidden-${j}`,
                      label: c.label,
                      disabled: !c.href,
                      onSelect: () => c.href && navigate(c.href),
                    }))}
                    trigger={
                      <button
                        type="button"
                        className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm bb-crumb bb-crumb--more"
                        aria-label="Show hidden levels"
                        title="Show hidden levels"
                      >
                        <Ellipsis className="bb-ico" aria-hidden />
                      </button>
                    }
                  />
                </>
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
