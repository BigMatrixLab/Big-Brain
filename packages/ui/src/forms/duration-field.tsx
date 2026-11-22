"use client";

import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Timer } from "lucide-react";
import { cx } from "../lib/cx";
import { useFieldId } from "../lib/use-id";
import { placePopover, type PopoverPlacement } from "../overlays/position";
import { Field, fieldDescribedBy, fieldTone, inputToneClass, type FieldBaseProps } from "./field";
import { ROW, Wheel } from "./time-wheel";

/** "1h 30m", "45m", "2h": short, so it fits a narrow field. "" for nothing chosen. */
export function formatDuration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes) || minutes <= 0) return "";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** "1 hour 30 minutes", for screen readers. */
function spokenDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const hours = h ? `${h} ${h === 1 ? "hour" : "hours"}` : "";
  const mins = m ? `${m} minutes` : "";
  return [hours, mins].filter(Boolean).join(" ");
}

export interface DurationFieldProps extends Omit<FieldBaseProps, "success"> {
  id?: string;
  /** Length in minutes. */
  value: number | null;
  onValueChange: (minutes: number) => void;
  onBlur?: () => void;
  /** Longest choice on the hours wheel. Default 12. */
  maxHours?: number;
  /** Minutes between choices on the minutes wheel. Default 5. */
  minuteStep?: number;
  disabled?: boolean;
  /** Something after the value inside the field, such as "Ends 4:00 PM". */
  after?: ReactNode;
}

/**
 * How long something takes, picked on two wheels like the time picker:
 * hours one at a time, minutes in steps of five. Reads "1h 30m".
 */
export const DurationField = forwardRef<HTMLButtonElement, DurationFieldProps>(function DurationField(
  { id: givenId, label, optional, hint, hintIcon, error, warning, labelAction, className, value, onValueChange, onBlur, maxHours = 12, minuteStep = 5, disabled, after },
  ref,
) {
  const id = useFieldId(givenId);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const controlRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => buttonRef.current as HTMLButtonElement);
  const [open, setOpen] = useState<null | { keyboard: boolean }>(null);
  const tone = fieldTone({ error, warning });

  const close = (returnFocus: boolean) => {
    setOpen(null);
    if (returnFocus) buttonRef.current?.focus();
    onBlur?.();
  };

  return (
    <Field htmlFor={id} label={label} optional={optional} hint={hint} hintIcon={hintIcon} error={error} warning={warning} labelAction={labelAction} className={className}>
      <div ref={controlRef} className="bb-control relative">
        <Timer className="bb-ico" aria-hidden />
        <button
          ref={buttonRef}
          id={id}
          type="button"
          className={cx("bb-input bb-durationfield", inputToneClass(tone))}
          disabled={disabled}
          aria-haspopup="dialog"
          aria-expanded={open !== null}
          aria-invalid={error ? true : undefined}
          aria-describedby={fieldDescribedBy(id, { error, warning, hint })}
          onClick={() => setOpen((o) => (o ? null : { keyboard: false }))}
          onKeyDown={(event) => {
            if ((event.altKey && event.key === "ArrowDown") || event.key === "ArrowDown") {
              event.preventDefault();
              setOpen({ keyboard: true });
            }
          }}
        >
          <span className="bb-durationfield__value" aria-hidden={value ? true : undefined}>{formatDuration(value) || <span className="text-text-muted">Choose a length</span>}</span>
          {value ? <span className="bb-sr">{spokenDuration(value)}</span> : null}
          {after ? <span className="bb-durationfield__after">{after}</span> : null}
          <ChevronDown className="bb-ico bb-durationfield__chev" aria-hidden />
        </button>
        {open ? (
          <DurationWheels anchorRef={controlRef} value={value ?? 0} maxHours={maxHours} step={minuteStep} focusWheel={open.keyboard} onSelect={onValueChange} onClose={close} />
        ) : null}
      </div>
    </Field>
  );
});

function DurationWheels({
  anchorRef,
  value,
  maxHours,
  step,
  focusWheel,
  onSelect,
  onClose,
}: {
  anchorRef: RefObject<HTMLElement | null>;
  value: number;
  maxHours: number;
  step: number;
  focusWheel: boolean;
  onSelect: (minutes: number) => void;
  onClose: (returnFocus: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<PopoverPlacement | null>(null);
  const hours = Array.from({ length: maxHours + 1 }, (_, i) => i);
  const minutes = Array.from({ length: Math.ceil(60 / step) }, (_, i) => i * step);
  const [total, setTotal] = useState(value);
  const h = Math.min(maxHours, Math.floor(total / 60));
  // A length off the step (an old meeting of 50 min with step 15) shows on the nearest step.
  const mIndex = Math.min(minutes.length - 1, Math.round((total % 60) / step));

  const commit = (next: number) => {
    setTotal(next);
    onSelect(next);
  };

  useLayoutEffect(() => {
    const place = () => {
      const a = anchorRef.current?.getBoundingClientRect();
      const el = ref.current;
      if (!a || !el) return;
      setPlacement(placePopover(a, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight }));
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [anchorRef]);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (ref.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [anchorRef, onClose]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" || (event.key === "Enter" && (event.target as HTMLElement).classList.contains("bb-wheel"))) {
      event.preventDefault();
      event.stopPropagation();
      onClose(true);
    } else if (event.key === "Tab" && ref.current) {
      event.preventDefault();
      event.stopPropagation();
      const items = Array.from(ref.current.querySelectorAll<HTMLElement>(".bb-wheel, .bb-cal__foot button"));
      const i = items.indexOf(document.activeElement as HTMLElement);
      items[(i + (event.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
    }
  };

  return createPortal(
    <div
      ref={ref}
      data-bb-overlay=""
      role="dialog"
      aria-label="Choose a length"
      className="bb-cal bb-timewheel bb-durationwheel fixed z-[70]"
      style={{ top: placement?.top ?? 0, left: placement?.left ?? 0, visibility: placement ? "visible" : "hidden" }}
      onKeyDown={onKeyDown}
    >
      <div className="bb-timewheel__body bb-durationwheel__body" style={{ height: ROW * 5 }}>
        <span className="bb-timewheel__band" style={{ top: ROW * 2, height: ROW }} aria-hidden />
        <Wheel label="Hours" items={hours} index={h} format={String} speak={(n) => `${n} ${n === 1 ? "hour" : "hours"}`} onChange={(i) => commit(i * 60 + (minutes[mIndex] ?? 0))} autoFocus={focusWheel} />
        <span className="bb-durationwheel__unit" aria-hidden>
          h
        </span>
        <Wheel label="Minutes" items={minutes} index={mIndex} format={(n) => String(n).padStart(2, "0")} speak={(n) => `${n} minutes`} onChange={(i) => commit(h * 60 + (minutes[i] ?? 0))} />
        <span className="bb-durationwheel__unit" aria-hidden>
          min
        </span>
      </div>
      <div className="bb-cal__foot">
        <button type="button" className="bb-cal__link bb-timewheel__done" onClick={() => onClose(true)}>
          Done
        </button>
      </div>
    </div>,
    document.body,
  );
}
