"use client";

import { useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "../lib/cx";
import { nextRovingIndex } from "./keyboard";

export interface SegmentedOption<V extends string = string> {
  value: V;
  /** Keep the word even when there is an icon. */
  label: string;
  icon?: LucideIcon;
  disabled?: boolean;
}

export interface SegmentedControlProps<V extends string = string> {
  /** Two to five views or filters of the same thing. */
  options: SegmentedOption<V>[];
  value: V;
  /** Applies at once; there is no Save button. */
  onValueChange: (value: V) => void;
  /** Accessible name, such as "Board view". */
  label: string;
  className?: string;
}

/**
 * Switches between views of the same content. Buttons with `aria-pressed`;
 * one tab stop, arrow keys move and choose. Spec: design/components/standard/SegmentedControl.
 */
export function SegmentedControl<V extends string = string>({
  options,
  value,
  onValueChange,
  label,
  className,
}: SegmentedControlProps<V>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = options.findIndex((option) => option.value === value);
  const tabStop = selectedIndex >= 0 ? selectedIndex : options.findIndex((option) => !option.disabled);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const key = event.key === "ArrowUp" ? "ArrowLeft" : event.key === "ArrowDown" ? "ArrowRight" : event.key;
    const next = nextRovingIndex(
      key,
      selectedIndex,
      options.map((option) => option.disabled === true),
      "horizontal",
    );
    const option = next === null ? undefined : options[next];
    if (next === null || !option) return;
    event.preventDefault();
    onValueChange(option.value);
    refs.current[next]?.focus();
  };

  return (
    <div role="group" aria-label={label} className={cx("bb-segctrl max-w-full", className)} onKeyDown={onKeyDown}>
      {options.map(({ value: optionValue, label: optionLabel, icon: Icon, disabled }, i) => (
        <button
          key={optionValue}
          ref={(node) => {
            refs.current[i] = node;
          }}
          type="button"
          aria-pressed={optionValue === value}
          tabIndex={i === tabStop ? 0 : -1}
          disabled={disabled}
          className="inline-flex items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-[var(--opacity-disabled)]"
          onClick={() => onValueChange(optionValue)}
        >
          {Icon ? <Icon className="bb-ico" aria-hidden /> : null}
          {optionLabel}
        </button>
      ))}
    </div>
  );
}
