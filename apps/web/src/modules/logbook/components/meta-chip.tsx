import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "@big-brain/ui";

export type MetaChipTone = "accent" | "success" | "danger" | "attention" | "muted";

/**
 * A small fact as a chip ("2 lines", "1 edit", "W45"), like the info chips on
 * Dashboard and Projects cards. Looks: `.bb-metachip`.
 */
export function MetaChip({ icon: Icon, tone, children, className }: { icon?: LucideIcon; tone?: MetaChipTone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("bb-metachip", tone && `is-${tone}`, className)}>
      {Icon ? <Icon className="bb-ico" aria-hidden /> : null}
      {children}
    </span>
  );
}

/** The missing weeks shown in the grid, as red week chips, oldest first: "W45 W46 W47". */
export function MissingWeekChips({ weekIds, total, label }: { weekIds: readonly string[]; total: number; label: (weekId: string) => string }) {
  const earlier = Math.max(0, total - weekIds.length);
  return (
    <span className="flex flex-wrap gap-1">
      {weekIds.map((id) => (
        <MetaChip key={id} tone="danger">
          {label(id)}
        </MetaChip>
      ))}
      {earlier > 0 ? <MetaChip tone="muted">+{earlier} earlier</MetaChip> : null}
    </span>
  );
}
