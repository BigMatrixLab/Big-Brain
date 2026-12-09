import { TriangleAlert } from "lucide-react";
import type { ClipUsage } from "@big-brain/types";
import { cx } from "@big-brain/ui";
import { mineUsageView } from "./clip-format";

export interface ClipUsageBarProps {
  usage: ClipUsage;
  /** "used": "42 MB of 100 MB used". "you": "You have used 42 MB of 100 MB". */
  wording?: "used" | "you";
  /** Extra classes on the wrapper. */
  className?: string;
}

/** The person's clip storage: a bar, the words, and an icon plus a word when it is nearly or fully used. */
export function ClipUsageBar({ usage, wording = "used", className }: ClipUsageBarProps) {
  const view = mineUsageView(usage);
  const text = wording === "you" ? `You have used ${view.used} of ${view.limit}` : `${view.used} of ${view.limit} used`;
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="type-meta text-text-muted">{text}</span>
        {view.near ? (
          <span className="type-meta inline-flex items-center gap-1 text-attention">
            <TriangleAlert className="bb-ico" aria-hidden />
            {view.full ? "Full" : "Almost full"}
          </span>
        ) : null}
      </div>
      <div
        role="progressbar"
        aria-label="Clip storage used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={view.percent}
        aria-valuetext={text}
        className="h-2 w-full overflow-hidden rounded-pill bg-separator"
      >
        <div className={cx("h-full rounded-pill", view.near ? "bg-attention" : "bg-accent")} style={{ width: `${view.percent}%` }} />
      </div>
    </div>
  );
}
