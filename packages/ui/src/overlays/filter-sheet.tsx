"use client";

import { useState, type ReactNode } from "react";
import { ListFilter } from "lucide-react";
import { Button } from "../actions/button";
import { Modal } from "./modal";

export interface FilterSheetProps {
  /** How many filters are on. Shown on the button as "Filters (2)". */
  activeCount: number;
  /** Clears every filter. Shown as a button in the sheet when something is on. */
  onClear?: () => void;
  /** Title of the sheet. Defaults to "Filters". */
  title?: string;
  /** The filter controls, stacked. */
  children: ReactNode;
  className?: string;
}

/**
 * Phone-only filters: one button that opens a bottom sheet holding every
 * filter control, so the page keeps its first screen for content. Hidden from
 * 640px up, where the page shows the controls inline.
 */
export function FilterSheet({ activeCount, onClear, title = "Filters", children, className }: FilterSheetProps) {
  const [open, setOpen] = useState(false);
  return (
    <div className={className ?? "sm:hidden"}>
      <Button size="sm" variant="secondary" icon={ListFilter} onClick={() => setOpen(true)} aria-haspopup="dialog">
        {activeCount ? `${title} (${activeCount})` : title}
      </Button>
      {open ? (
        <Modal
          open
          onClose={() => setOpen(false)}
          title={title}
          footer={
            <>
              {onClear && activeCount ? (
                <Button variant="ghost" onClick={onClear}>
                  Clear filters
                </Button>
              ) : null}
              <Button variant="solid" onClick={() => setOpen(false)}>
                Show results
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-4">{children}</div>
        </Modal>
      ) : null}
    </div>
  );
}
