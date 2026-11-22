"use client";

import {
  useId,
  useRef,
  type AnchorHTMLAttributes,
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "../lib/cx";
import { useGlide } from "../lib/glide";
import { nextRovingIndex } from "./keyboard";

interface TabBase {
  id: string;
  /** A noun of one or two words. */
  label: string;
  icon?: LucideIcon;
  /** Grey pill after the label. */
  count?: number;
  /** Red pill: something needs attention. */
  countAlert?: boolean;
  /** Spoken after the label, for example "2 unread". Defaults to the number. */
  countLabel?: string;
}

export interface TabItem extends TabBase {
  disabled?: boolean;
}

function TabInner({ label, icon: Icon, count, countAlert, countLabel }: TabBase) {
  return (
    <>
      {Icon ? <Icon className="bb-ico" aria-hidden /> : null}
      {label}
      {count !== undefined ? (
        <span className={cx("bb-tab__count", countAlert && "is-alert")}>
          <span aria-hidden>{count}</span>
          <span className="bb-sr">, {countLabel ?? count}</span>
        </span>
      ) : null}
    </>
  );
}

export interface TabsProps {
  items: TabItem[];
  /** Selected tab id. Keep it in the URL so links and Back work. */
  value: string;
  onValueChange: (id: string) => void;
  /** Accessible name of the tab list, such as "Project sections". */
  label: string;
  /** Content of the selected tab, rendered in its tab panel. */
  children?: ReactNode;
  className?: string;
  panelClassName?: string;
}

/** Tabs that switch content in place. Spec: design/components/standard/Tabs. */
export function Tabs({ items, value, onValueChange, label, children, className, panelClassName }: TabsProps) {
  const base = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const listRef = useRef<HTMLDivElement>(null);
  useGlide(listRef, ".bb-tab");
  const tabId = (id: string) => `${base}-tab-${id}`;
  const panelId = (id: string) => `${base}-panel-${id}`;
  const hasPanel = children !== undefined;

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const current = items.findIndex((item) => item.id === value);
    const next = nextRovingIndex(
      event.key,
      current,
      items.map((item) => item.disabled === true),
      "horizontal",
    );
    const item = next === null ? undefined : items[next];
    if (next === null || !item) return;
    event.preventDefault();
    onValueChange(item.id);
    refs.current[next]?.focus();
  };

  return (
    <>
      <div
        ref={listRef}
        role="tablist"
        aria-label={label}
        className={cx("bb-tabs max-sm:overflow-x-auto max-sm:pb-px", className)}
        onKeyDown={onKeyDown}
      >
        {items.map((item, i) => {
          const selected = item.id === value;
          return (
            <button
              key={item.id}
              ref={(node) => {
                refs.current[i] = node;
              }}
              type="button"
              role="tab"
              id={tabId(item.id)}
              aria-selected={selected}
              aria-controls={hasPanel && selected ? panelId(item.id) : undefined}
              tabIndex={selected ? 0 : -1}
              disabled={item.disabled}
              className="bb-tab inline-flex shrink-0 items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-[var(--opacity-disabled)]"
              onClick={() => onValueChange(item.id)}
            >
              <TabInner {...item} />
            </button>
          );
        })}
      </div>
      {hasPanel ? (
        <div
          role="tabpanel"
          id={panelId(value)}
          aria-labelledby={tabId(value)}
          tabIndex={0}
          className={cx("outline-none", panelClassName)}
        >
          {children}
        </div>
      ) : null}
    </>
  );
}

export interface LinkTabItem extends TabBase {
  href: string;
}

type LinkComponent = ComponentType<AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>;

export interface LinkTabsProps {
  items: LinkTabItem[];
  /** Id of the page being shown. */
  current: string;
  /** Accessible name of the navigation, such as "Project sections". */
  label: string;
  /** Link component, such as Next's `Link`. Defaults to a plain anchor. */
  linkAs?: LinkComponent | "a";
  className?: string;
}

/**
 * Tabs that navigate between pages: links in a `nav`, the current one marked
 * `aria-current="page"`. Same look as Tabs.
 */
export function LinkTabs({ items, current, label, linkAs: LinkTag = "a", className }: LinkTabsProps) {
  const navRef = useRef<HTMLElement>(null);
  useGlide(navRef, ".bb-tab");
  return (
    <nav ref={navRef} aria-label={label} className={cx("bb-tabs max-sm:overflow-x-auto max-sm:pb-px", className)}>
      {items.map((item) => {
        const selected = item.id === current;
        return (
          <LinkTag
            key={item.id}
            href={item.href}
            aria-current={selected ? "page" : undefined}
            className={cx(
              "bb-tab inline-flex shrink-0 items-center gap-1.5 no-underline",
              // Standard's CSS styles [aria-selected="true"] only; mirror it for the current link.
              // FUI's CSS styles [aria-current="page"] itself (the pale grey selected tab).
              selected &&
                "standard:font-semibold standard:text-text standard:after:absolute standard:after:inset-x-0 standard:after:-bottom-px standard:after:h-0.5 standard:after:rounded-pill standard:after:bg-accent standard:[&_.bb-ico]:text-accent-text",
            )}
          >
            <TabInner {...item} />
          </LinkTag>
        );
      })}
    </nav>
  );
}
