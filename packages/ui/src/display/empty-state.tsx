import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "../lib/cx";

export type EmptyStateTone = "accent" | "success";

export interface EmptyStateProps {
  /** One Lucide icon in a tile. No mascots or stock art. */
  icon: LucideIcon;
  /** First use: what goes here. No results: repeat the search. All done: celebrate briefly. */
  title: ReactNode;
  /** One line of help. */
  children?: ReactNode;
  /** One main action (a Button), plus an optional secondary one. */
  action?: ReactNode;
  secondaryAction?: ReactNode;
  /** "success" tints the tile green for "You are all caught up". */
  tone?: EmptyStateTone;
  /** Short machine-style line above the title (FUI shows it, for example "Meetings · 0 scheduled"). */
  code?: ReactNode;
  /** Heading level for the title, to fit the page outline. */
  headingLevel?: 1 | 2 | 3 | 4;
  /** Draws its own panel. Leave off when the empty state sits inside an existing panel or table. */
  panel?: boolean;
  /**
   * For error states: announces the title and the line of help with `role="alert"`.
   * The icon and the actions (Retry) stay outside the alert, so only what happened is read out.
   */
  alert?: boolean;
  className?: string;
}

/** Explains why a space is empty and gives the next step. Spec: design/components/standard/EmptyState. */
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  secondaryAction,
  tone = "accent",
  code,
  headingLevel = 3,
  panel = false,
  alert = false,
  className,
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div className={cx(panel && "bb-panel bb-cut", "bb-empty min-w-0", className)}>
      <span className={cx("bb-empty__icon", tone === "success" && "bg-success-soft text-success")} aria-hidden>
        <Icon className="bb-ico" aria-hidden />
      </span>
      {code && <span className="bb-empty__code fui:uppercase">{code}</span>}
      {/* `contents` keeps the title and text as direct flex items of the empty state. */}
      <div role={alert ? "alert" : undefined} className="contents">
        <Heading className="bb-empty__title bb-section m-0">{title}</Heading>
        {children && <p className="bb-empty__text bb-muted m-0">{children}</p>}
      </div>
      {(action || secondaryAction) && (
        <div className="bb-empty__actions">
          {action}
          {secondaryAction}
        </div>
      )}
    </div>
  );
}
