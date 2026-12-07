"use client";

import { forwardRef, useEffect, useId, useState, type HTMLAttributes, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ChevronDown, TriangleAlert } from "lucide-react";
import { cardCodeStyle } from "../lib/card-code";
import { CardScroll } from "../lib/card-scroll";
import { cx } from "../lib/cx";
import { rollDigits } from "../display/rolling-number";
import { tileStyle, type TileTone } from "./tone";

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  /** A noun: "Budget", "This week". Rendered as a heading. */
  title: ReactNode;
  headingLevel?: 2 | 3 | 4;
  /** Icon in the small tile before the title. */
  icon?: LucideIcon;
  /** Tile colour. Defaults to accent, or danger for the alert variant. */
  iconTone?: TileTone;
  /** The freshest fact: "Updated 2 min ago". */
  meta?: ReactNode;
  /** Up to two header actions: a "View all" link or icon buttons. */
  actions?: ReactNode;
  /** Form buttons, right aligned under a hairline. */
  footer?: ReactNode;
  /** Alert: danger border and title, for problems such as an overspend. */
  variant?: "default" | "alert";
  /** Selected or focused panel: amber ring (Standard) or corner brackets (FUI). */
  selected?: boolean;
  /** Shows a chevron that hides the body and footer. */
  collapsible?: boolean;
  /** Controlled collapsed state. */
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** Remembers the collapsed state in this browser under this key. */
  storageKey?: string;
  /** Extra classes for the body, for example to remove padding around a table. */
  bodyClassName?: string;
  /** "viewport": a long body stops at the bottom of the window and scrolls inside (FUI). See CardScroll. */
  fit?: "viewport";
  /** The body's scroll arrow, or scrolling to the end, loads the next batch. See CardScroll. */
  onReachEnd?: () => void;
}

const STORE_PREFIX = "bb.panel.";

/**
 * A short count or figure ("4 waiting", "12 people", "16 / 35"). FUI shows it
 * in the header's top bar; anything else goes to the sub header.
 */
function isMetric(meta: ReactNode): boolean {
  if (typeof meta === "number") return true;
  return typeof meta === "string" && meta.length <= 16 && /^\s*[\d৳]/.test(meta);
}

function readStored(key: string | undefined): boolean | null {
  if (!key) return null;
  try {
    const value = window.localStorage.getItem(STORE_PREFIX + key);
    return value === null ? null : value === "1";
  } catch {
    return null;
  }
}

function writeStored(key: string | undefined, collapsed: boolean): void {
  if (!key) return;
  try {
    window.localStorage.setItem(STORE_PREFIX + key, collapsed ? "1" : "0");
  } catch {
    // Storage can be blocked; the panel still works for this visit.
  }
}

/** Panel. Spec: design/components/standard/Panel. */
export const Panel = forwardRef<HTMLElement, PanelProps>(function Panel(
  {
    title,
    headingLevel = 3,
    icon,
    iconTone,
    meta,
    actions,
    footer,
    variant = "default",
    selected,
    collapsible,
    collapsed: collapsedProp,
    defaultCollapsed = false,
    onCollapsedChange,
    storageKey,
    bodyClassName,
    fit,
    onReachEnd,
    className,
    children,
    ...rest
  },
  ref,
) {
  const id = useId();
  const titleId = `${id}-title`;
  const bodyId = `${id}-body`;
  const [collapsedState, setCollapsedState] = useState(defaultCollapsed);
  const collapsed = collapsible ? (collapsedProp ?? collapsedState) : false;

  useEffect(() => {
    const stored = readStored(storageKey);
    if (stored !== null) setCollapsedState(stored);
  }, [storageKey]);

  const toggle = () => {
    const next = !collapsed;
    setCollapsedState(next);
    writeStored(storageKey, next);
    onCollapsedChange?.(next);
  };

  const Heading = `h${headingLevel}` as const;
  const Icon = icon ?? (variant === "alert" ? TriangleAlert : undefined);
  const tone = iconTone ?? (variant === "alert" ? "danger" : "accent");

  const panel = (
    <section
      ref={ref}
      aria-labelledby={titleId}
      className={cx("bb-panel bb-cut", variant === "alert" && "bb-panel--alert", className)}
      {...rest}
      style={cardCodeStyle(title, rest.style)}
    >
      <div className="bb-panel__head">
        <span className="flex min-w-0 items-center gap-2.5">
          {Icon ? (
            <span className="bb-icon-tile bb-icon-tile--sm" style={tileStyle(tone)} aria-hidden>
              <Icon className="bb-ico" aria-hidden />
            </span>
          ) : null}
          <Heading id={titleId} className={cx("bb-label truncate", variant === "alert" && "text-danger")}>
            {title}
          </Heading>
        </span>
        {/* Standard lets meta drop under the title and actions stay right (cards.css); FUI keeps one row. */}
        {meta || actions || collapsible ? (
          <span className="bb-panel__side flex shrink-0 items-center gap-0.5 standard:contents">
            {meta ? <span className={cx("bb-panel__meta", isMetric(meta) && "bb-panel__meta--metric")}>{rollDigits(meta)}</span> : null}
            {actions ? <span className="bb-panel__actions flex items-center gap-0.5">{actions}</span> : null}
            {collapsible ? (
              <button
                type="button"
                className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm"
                aria-expanded={!collapsed}
                aria-controls={bodyId}
                aria-label={collapsed ? "Expand panel" : "Collapse panel"}
                title={collapsed ? "Expand panel" : "Collapse panel"}
                onClick={toggle}
              >
                <ChevronDown className={cx("bb-ico transition-transform", collapsed && "-rotate-90")} aria-hidden />
              </button>
            ) : null}
          </span>
        ) : null}
      </div>
      <div id={bodyId} hidden={collapsed}>
        <CardScroll className={cx("bb-panel__body", bodyClassName)} fit={fit} onReachEnd={onReachEnd}>
          {children}
        </CardScroll>
        {footer ? <div className="bb-panel__foot">{footer}</div> : null}
      </div>
    </section>
  );

  return selected ? <div className="bb-bracketed">{panel}</div> : panel;
});
