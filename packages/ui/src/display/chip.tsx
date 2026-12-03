import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { LucideIcon } from "lucide-react";
import { Check, X } from "lucide-react";
import { cx } from "../lib/cx";

interface ChipCommon {
  /** The value: "Research", "Nadia". */
  label: string;
  /** Leading colour dot. A colour from the API (label or role colour) or a token such as "var(--danger)". */
  swatch?: string;
  /** Leading Lucide icon, used instead of a swatch. */
  icon?: LucideIcon;
  /** Filter chips name the field in grey: "Assignee:" then the value. */
  field?: string;
  className?: string;
}

export interface ChipProps extends ChipCommon {
  /** Shows a remove button. Its accessible name reads "Remove filter Assignee: Nadia". */
  onRemove?: () => void;
  /** Overrides the remove button's accessible name. */
  removeLabel?: string;
  /** Lets a parent move focus to the remove button after a sibling is removed. */
  removeRef?: (el: HTMLButtonElement | null) => void;
}

function ChipContent({ label, swatch, icon: Icon, field }: ChipCommon) {
  return (
    <>
      {swatch && <span className="bb-chip__swatch" style={{ "--chip": swatch } as CSSProperties} aria-hidden />}
      {!swatch && Icon && <Icon className="bb-ico" aria-hidden />}
      {field && <span className="bb-muted">{field}:</span>}
      {field ? ` ${label}` : label}
    </>
  );
}

/** Card label or filter value, optionally removable. Spec: design/components/standard/Chip. */
export function Chip({ onRemove, removeLabel, removeRef, className, ...content }: ChipProps) {
  const name = removeLabel ?? (content.field ? `Remove filter ${content.field}: ${content.label}` : `Remove ${content.label}`);
  return (
    <span className={cx("bb-chip", className)}>
      <ChipContent {...content} />
      {onRemove && (
        <button type="button" ref={removeRef} aria-label={name} title={name} onClick={onRemove}>
          <X className="bb-ico" aria-hidden />
        </button>
      )}
    </span>
  );
}

export interface ToggleChipProps extends ChipCommon {
  selected: boolean;
  onSelectedChange: (selected: boolean) => void;
  disabled?: boolean;
}

/**
 * A chip people switch on and off to filter, such as a label in a filter bar.
 * It is a toggle button (`aria-pressed`) and shows a check when on, so the state is not colour alone.
 */
export function ToggleChip({ selected, onSelectedChange, disabled, className, ...content }: ToggleChipProps) {
  return (
    <button
      type="button"
      className={cx(
        "bb-chip cursor-pointer focus-visible:shadow-focus disabled:cursor-not-allowed disabled:opacity-50",
        "aria-pressed:bg-accent-soft aria-pressed:text-accent-text",
        // Standard marks selection in ink (decision 0014); the accent is a highlight only.
        "standard:aria-pressed:bg-(--ink) standard:aria-pressed:text-(--on-ink)",
        className,
      )}
      aria-pressed={selected}
      disabled={disabled}
      onClick={() => onSelectedChange(!selected)}
    >
      {selected && <Check className="bb-ico" aria-hidden />}
      <ChipContent {...content} icon={selected ? undefined : content.icon} />
    </button>
  );
}

export interface ActiveFilter {
  id: string;
  field: string;
  value: string;
  icon?: LucideIcon;
}

export interface FilterChipsProps {
  filters: ActiveFilter[];
  onRemove: (id: string) => void;
  /** Shows "Clear all" at the end of the row. */
  onClearAll?: () => void;
  /** Names the row for screen readers. */
  label?: string;
  className?: string;
}

/**
 * The row of active filters: "Field: value" chips, each removable, ending in Clear all.
 * After a chip is removed, focus moves to the next chip so keyboard users keep their place.
 * When none are left the row stays mounted (empty, with "No filters applied" for screen
 * readers) and takes focus, so focus is never dropped to the page.
 */
export function FilterChips({ filters, onRemove, onClearAll, label = "Active filters", className }: FilterChipsProps) {
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const group = useRef<HTMLDivElement>(null);
  const [focusIndex, setFocusIndex] = useState<number | null>(null);

  useEffect(() => {
    if (focusIndex === null) return;
    const next = filters[Math.min(focusIndex, filters.length - 1)];
    const target = next ? buttons.current.get(next.id) : group.current;
    target?.focus();
    setFocusIndex(null);
  }, [filters, focusIndex]);

  const empty = filters.length === 0;
  return (
    <div
      ref={group}
      role="group"
      aria-label={label}
      tabIndex={-1}
      className={cx(empty ? "bb-sr" : "bb-row gap-1.5", className)}
    >
      {empty && "No filters applied"}
      {filters.map((f, index) => (
        <Chip
          key={f.id}
          field={f.field}
          label={f.value}
          icon={f.icon}
          removeRef={(el) => {
            if (el) buttons.current.set(f.id, el);
            else buttons.current.delete(f.id);
          }}
          onRemove={() => {
            setFocusIndex(index);
            onRemove(f.id);
          }}
        />
      ))}
      {onClearAll && !empty && (
        <button
          type="button"
          className="bb-link ml-1 cursor-pointer text-[13px]"
          onClick={() => {
            setFocusIndex(0);
            onClearAll();
          }}
        >
          Clear all
        </button>
      )}
    </div>
  );
}
