"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { FileText, FolderKanban, Calendar, Hash, ListChecks, PiggyBank, User, Wallet } from "lucide-react";
import { cx, SkeletonItem } from "@big-brain/ui";
import type { SearchKind } from "@big-brain/types";

/** What a row in the command menu is. Local items (pages, actions, people) and server results share it. */
export interface CommandItem {
  /** Stable id, also stored in the recent list: "page:/projects/", "action:new-project", "person:usr_x". Server results start with "result:". */
  id: string;
  label: string;
  group: string;
  icon?: LucideIcon;
  leading?: ReactNode;
  /** Muted text after the label. */
  hint?: string;
  keywords?: string;
  href?: string;
  run?: () => void;
}

/** One Lucide icon per kind of server result (all from the icon vocabulary). */
export const KIND_ICONS: Record<SearchKind, LucideIcon> = {
  person: User,
  project: FolderKanban,
  card: ListChecks,
  meeting: Calendar,
  channel: Hash,
  document: FileText,
  fund: Wallet,
  funding_call: PiggyBank,
};

interface CommandRowProps {
  /** DOM id, referenced by the input's aria-activedescendant. */
  domId: string;
  item: CommandItem;
  selected: boolean;
  onHover: () => void;
  onRun: () => void;
}

/** One option in the results list. */
export function CommandRow({ domId, item, selected, onHover, onRun }: CommandRowProps) {
  const Icon = item.icon;
  return (
    <div
      id={domId}
      role="option"
      aria-selected={selected}
      className={cx("bb-menu__item cursor-pointer", selected && "is-active")}
      onPointerMove={onHover}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onRun}
    >
      {item.leading ?? (Icon ? <Icon className="bb-ico" aria-hidden /> : null)}
      <span className="min-w-0 truncate">{item.label}</span>
      {item.hint ? <span className="bb-muted min-w-0 truncate text-[12px]">{item.hint}</span> : null}
    </div>
  );
}

/** Skeleton rows while the server is asked, or what went wrong with a Retry. */
export function SearchStatusRows({ status, onRetry }: { status: "loading" | "error"; onRetry: () => void }) {
  if (status === "loading") {
    return (
      <div role="status" aria-label="Searching" className="flex flex-col gap-3 px-2.5 py-2">
        <SkeletonItem />
        <SkeletonItem />
      </div>
    );
  }
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-2">
      <p className="bb-muted m-0 text-[13px]">Could not search everything. Pages and actions still work.</p>
      <button type="button" className="bb-btn bb-btn--ghost bb-btn--sm" onClick={onRetry}>
        Retry search
      </button>
    </div>
  );
}
