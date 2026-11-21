import { forwardRef, useState, type CSSProperties, type InputHTMLAttributes, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "../lib/cx";
import { useFieldId } from "../lib/use-id";
import { describedBy, FieldError, FieldHint } from "./shared";

export interface SliderProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "defaultValue" | "min" | "max" | "step" | "children"> {
  value?: number;
  defaultValue?: number;
  min?: number;
  max?: number;
  step?: number;
  /** Fires live while dragging. */
  onValueChange?: (value: number) => void;
  /** Visible label above the slider. Without it, pass aria-label. */
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  /** Meaningful icon at each end (quiet and loud). */
  startIcon?: LucideIcon;
  endIcon?: LucideIcon;
  /** Shows the current value on the right. On by default. */
  showValue?: boolean;
  /** Readout text, for example `(v) => v + "%"`. */
  formatValue?: (value: number) => string;
  /** Spoken value for aria-valuetext, for example `(v) => v + " percent"`. Defaults to formatValue. */
  valueText?: (value: number) => string;
  /** Class for the range input itself (width). */
  inputClassName?: string;
}

/** Native range with end icons and a value readout. Spec: design/components/standard/Slider. */
export const Slider = forwardRef<HTMLInputElement, SliderProps>(function Slider(
  {
    value,
    defaultValue,
    min = 0,
    max = 100,
    step = 1,
    onValueChange,
    onChange,
    label,
    hint,
    error,
    startIcon: StartIcon,
    endIcon: EndIcon,
    showValue = true,
    formatValue = String,
    valueText,
    inputClassName,
    className,
    style,
    id,
    ...rest
  },
  ref,
) {
  const inputId = useFieldId(id);
  const [inner, setInner] = useState(defaultValue ?? min);
  const current = value !== undefined ? value : inner;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;
  const framed = label !== undefined || hint || error;
  // How far along the track the value sits; Standard paints the filled part with it (WebKit has no progress pseudo).
  const fill = max > min ? ((Math.min(max, Math.max(min, current)) - min) / (max - min)) * 100 : 0;

  const row = (
    <div
      className={cx("bb-row flex-nowrap gap-2.5 text-text-muted", !framed && className)}
      style={framed ? undefined : style}
    >
      {StartIcon && <StartIcon className="bb-ico" aria-hidden />}
      <input
        ref={ref}
        id={inputId}
        type="range"
        className={cx("bb-range min-w-0 flex-1 disabled:cursor-not-allowed disabled:opacity-(--opacity-disabled)", inputClassName)}
        min={min}
        max={max}
        step={step}
        {...rest}
        value={current}
        style={{ "--bb-range-fill": `${fill}%` } as CSSProperties}
        aria-valuetext={(valueText ?? formatValue)(current)}
        aria-invalid={error ? true : rest["aria-invalid"]}
        aria-describedby={describedBy(hintId, errorId, rest["aria-describedby"])}
        onChange={(event) => {
          const next = Number(event.currentTarget.value);
          if (value === undefined) setInner(next);
          onChange?.(event);
          onValueChange?.(next);
        }}
      />
      {EndIcon && <EndIcon className="bb-ico" aria-hidden />}
      {showValue && (
        <span className="bb-mono bb-range__val w-10 shrink-0 text-text" aria-hidden>
          {formatValue(current)}
        </span>
      )}
    </div>
  );

  if (!framed) return row;
  return (
    <div className={cx("bb-field min-w-0", className)} style={style}>
      {label !== undefined && (
        <label className="bb-label" htmlFor={inputId}>
          {label}
        </label>
      )}
      {row}
      {hint && <FieldHint id={hintId}>{hint}</FieldHint>}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
});
