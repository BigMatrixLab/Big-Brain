import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ChevronDown, CircleCheck, ListChecks, RotateCcw } from "lucide-react";
import { cx } from "../lib/cx";
import { RollingNumber } from "../display/rolling-number";

export interface LoadMoreBarProps {
  /** Items on screen. */
  shown: number;
  /** Items in all, when the server says. */
  total?: number;
  /** "entries", "notifications". */
  noun: string;
  /** How many the next click loads, for the button: "Load 25 more". */
  next?: number;
  /** More can be loaded. */
  hasMore: boolean;
  onLoadMore: () => void;
  busy?: boolean;
  /** The last load failed: the button becomes Retry and the message shows. */
  error?: ReactNode;
  icon?: LucideIcon;
  className?: string;
}

/**
 * The foot of a long list, built like a fund card's "Ledger closed" strip:
 * a bracketed mark, "Showing" over the count, and the action as a chip on
 * the right ("Load 25 more", Retry, or "All loaded"). Sits inside the card.
 * Looks: `.bb-loadbar`.
 */
export function LoadMoreBar({ shown, total, noun, next, hasMore, onLoadMore, busy = false, error, icon: Icon = ListChecks, className }: LoadMoreBarProps) {
  const done = !hasMore && !error;
  return (
    <div className={cx("bb-loadbar", error ? "is-error" : done && "is-done", className)}>
      <span className="bb-loadbar__mark" aria-hidden>
        {done ? <CircleCheck className="bb-ico" aria-hidden /> : <Icon className="bb-ico" aria-hidden />}
      </span>
      <span className="bb-loadbar__read" aria-live="polite">
        <span className="bb-loadbar__label">{error ? "Could not load more" : done ? "End of the list" : "Showing"}</span>
        <span className="bb-loadbar__value">
          {total !== undefined ? (
            <>
              <RollingNumber value={shown} /> <span>of <RollingNumber value={total} /></span> {noun}
            </>
          ) : (
            <>
              <RollingNumber value={shown} /> {noun}
            </>
          )}
        </span>
        {error ? <span className="bb-loadbar__error" role="alert">{error}</span> : null}
      </span>
      {done ? (
        <span className="bb-loadbar__chip is-static">All loaded</span>
      ) : (
        <button type="button" className="bb-loadbar__chip" onClick={onLoadMore} disabled={busy} aria-busy={busy || undefined}>
          {busy ? <span className="bb-loadbar__spin" aria-hidden /> : error ? <RotateCcw className="bb-ico" aria-hidden /> : <ChevronDown className="bb-ico" aria-hidden />}
          {busy ? "Loading..." : error ? "Retry" : next ? `Load ${next} more` : "Load more"}
        </button>
      )}
    </div>
  );
}
