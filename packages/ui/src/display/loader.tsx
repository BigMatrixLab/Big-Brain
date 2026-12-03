import type { CSSProperties, ReactNode } from "react";
import { cx } from "../lib/cx";
import { Button } from "../actions/button";

type Length = number | string;

function len(value: Length | undefined): string | undefined {
  return typeof value === "number" ? `${value}px` : value;
}

export type SkeletonShape = "line" | "avatar" | "tile" | "block";

export interface SkeletonProps {
  /** line: a text row. avatar: a circle. tile: an icon tile. block: a card or image area. */
  shape?: SkeletonShape;
  /** Width as px (number) or any CSS length ("70%"). */
  width?: Length;
  /** Height as px or a CSS length. Lines default to the theme's 12px, avatars and tiles to 32px. */
  height?: Length;
  className?: string;
}

const SHAPE_CLASS: Record<SkeletonShape, string> = {
  line: "",
  avatar: "rounded-pill",
  tile: "rounded-control",
  block: "rounded-card",
};

/** One pulsing placeholder in the shape of the content it stands for. Spec: design/components/standard/Loader. */
export function Skeleton({ shape = "line", width, height, className }: SkeletonProps) {
  const square = shape === "avatar" || shape === "tile";
  const size = square ? (width ?? height ?? 32) : undefined;
  const style: CSSProperties = {
    width: len(square ? size : (width ?? "100%")),
    height: len(square ? size : (height ?? (shape === "block" ? 96 : undefined))),
  };
  return <span className={cx("bb-skel flex-none", SHAPE_CLASS[shape], className)} style={style} aria-hidden />;
}

export interface LoadingRegionProps {
  /** What is loading, for screen readers: "Loading cards". */
  label: string;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
}

/** Wraps skeletons: sets `aria-busy` and names what is loading. Never show "No results" while this is up. */
export function LoadingRegion({ label, children, className, style }: LoadingRegionProps) {
  return (
    <div aria-busy="true" aria-label={label} role="status" className={className} style={style}>
      <span className="bb-sr">{label}</span>
      {children}
    </div>
  );
}

export interface SkeletonTextProps {
  /** Widths of each line, top to bottom. */
  lines?: Length[];
  className?: string;
}

/** A paragraph of skeleton lines. */
export function SkeletonText({ lines = ["90%", "60%"], className }: SkeletonTextProps) {
  return (
    <span className={cx("flex flex-col gap-3", className)} aria-hidden>
      {lines.map((w, i) => (
        <Skeleton key={i} width={w} />
      ))}
    </span>
  );
}

export interface SkeletonItemProps {
  /** Leading avatar circle or icon tile. */
  leading?: "avatar" | "tile";
  className?: string;
}

/** A list row: avatar or tile, a title line and a shorter meta line. Matches the Loader preview. */
export function SkeletonItem({ leading = "tile", className }: SkeletonItemProps) {
  return (
    <span className={cx("flex items-center gap-2.5", className)} aria-hidden>
      <Skeleton shape={leading} />
      <span className="flex flex-1 flex-col gap-1.5">
        <Skeleton width="70%" />
        <Skeleton width="40%" height={10} />
      </span>
    </span>
  );
}

export interface SpinnerProps {
  /** Visible label beside the spinner ("Saving..."). Without one, screen readers hear `srLabel`. */
  label?: ReactNode;
  srLabel?: string;
  className?: string;
}

/** A spinner for 1 to 10 second waits, in buttons and small regions. */
export function Spinner({ label, srLabel = "Loading", className }: SpinnerProps) {
  return (
    <span role="status" className={cx("inline-flex items-center gap-2", className)}>
      <span className="bb-spin text-accent-text standard:text-current" aria-hidden />
      {label ?? <span className="bb-sr">{srLabel}</span>}
    </span>
  );
}

export interface ProgressBarProps {
  /** Step label, always visible: "Exporting chat history". */
  label: string;
  /** 0 to 100. Leave out for an indeterminate bar when the length is unknown. */
  value?: number;
  /** Estimate and reassurance: "About 1 minute left. You can keep working." */
  hint?: ReactNode;
  /** Shows a Cancel button. Required for jobs over 10 seconds. */
  onCancel?: () => void;
  cancelLabel?: string;
  /** Shows the spinner before the label. */
  spinner?: boolean;
  className?: string;
}

/** A progress bar for long jobs, with a step label, an estimate and Cancel. */
export function ProgressBar({ label, value, hint, onCancel, cancelLabel = "Cancel", spinner = true, className }: ProgressBarProps) {
  const determinate = typeof value === "number" && Number.isFinite(value);
  const pct = determinate ? Math.round(Math.min(100, Math.max(0, value))) : undefined;
  return (
    <div className={cx("flex min-w-0 flex-col gap-2.5", className)}>
      <div className="flex items-center justify-between gap-3 text-[13px]">
        <span className="flex min-w-0 items-center gap-2">
          {spinner && <span className="bb-spin text-accent-text standard:text-current" aria-hidden />}
          {label}
        </span>
        {pct !== undefined && <span className="bb-mono bb-muted">{pct}%</span>}
      </div>
      {determinate ? (
        <div
          className="bb-progress"
          role="progressbar"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
        >
          <span style={{ width: `${pct}%` }} />
        </div>
      ) : (
        <div className="bb-scanner" role="progressbar" aria-label={label} aria-busy="true" />
      )}
      {(hint || onCancel) && (
        <div className="flex items-center justify-between gap-3">
          <span className="bb-muted text-[12px]">{hint}</span>
          {onCancel && (
            <Button variant="ghost" size="sm" onClick={onCancel}>
              {cancelLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
