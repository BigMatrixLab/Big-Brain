import {
  forwardRef,
  useCallback,
  type RefObject,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FocusEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { Calendar, Clock, X } from "lucide-react";
import { dhakaDayKey, formatDate, formatDayKey } from "@big-brain/shared";
import { cx } from "../lib/cx";
import { useFieldId } from "../lib/use-id";
import { Field, fieldDescribedBy, fieldTone, inputToneClass, type FieldBaseProps } from "./field";
import { useBlurValidation, useControllableValue } from "./use-controllable";
import { DateCalendar, addDays } from "./date-calendar";
import { TimeWheel, displayTime } from "./time-wheel";

export interface DateQuickPick {
  label: string;
  /** "YYYY-MM-DD" (or "HH:MM" for a time field). */
  value: string;
}

export interface DateFieldProps
  extends Omit<FieldBaseProps, "success">,
    Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "value" | "defaultValue" | "type" | "size" | "min" | "max"> {
  /** Date ("YYYY-MM-DD") or time in Dhaka ("HH:MM"). Default date. */
  type?: "date" | "time";
  value?: string;
  defaultValue?: string;
  /** "YYYY-MM-DD" (or "HH:MM"); "" when cleared. */
  onValueChange?: (value: string) => void;
  /** Earliest allowed value. The picker blocks earlier ones; typed ones get an error on blur. */
  min?: string;
  max?: string;
  /** Quick picks under the field. `true` gives Today, Tomorrow and Next Sunday (Dhaka). Dates only. */
  quickPicks?: boolean | DateQuickPick[];
  /** Adds a "No date" pick that clears the value. */
  clearable?: boolean;
  /** Today's date as "YYYY-MM-DD". Defaults to today in Dhaka; set it for stable tests. */
  today?: string;
  /** Class for the `<input>` itself. `className` goes on the field wrapper. */
  inputClassName?: string;
}

function defaultPicks(today: string): DateQuickPick[] {
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  return [
    { label: "Today", value: today },
    { label: "Tomorrow", value: addDays(today, 1) },
    { label: "Next Sunday", value: addDays(today, weekday === 0 ? 7 : 7 - weekday) },
  ];
}

/** "Thu 20 Nov 2026" for a "YYYY-MM-DD" calendar day. */
function displayDay(day: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? formatDayKey(day) : day;
}

const noSubscribe = () => () => {};
const dhakaToday = () => dhakaDayKey(Date.now());
const noToday = () => null;

/** Today in Dhaka on the client; null in the static render so hydration matches. */
function useDhakaToday(): string | null {
  return useSyncExternalStore(noSubscribe, dhakaToday, noToday);
}

interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** The input's box inside its wrapper, so the overlay sits exactly on it in any theme's layout. */
function useInputBox(ref: RefObject<HTMLInputElement | null>, active: boolean): Box | undefined {
  const [box, setBox] = useState<Box | undefined>(undefined);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    const measure = () =>
      setBox({ top: el.offsetTop, left: el.offsetLeft, width: el.offsetWidth, height: el.offsetHeight });
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, active]);
  return box;
}

/**
 * Date or time input. At rest it reads "Thu 20 Nov 2026"; while focused it
 * shows the browser's editable fields so people can type. On click or
 * Alt+Down, dates open the theme's month calendar (DateCalendar) and times the
 * time wheels (TimeWheel). At rest a time reads "3:00 PM".
 * Values are "YYYY-MM-DD" (or "HH:MM"), in Dhaka time.
 * Spec: design/components/standard/DateField.
 */
export const DateField = forwardRef<HTMLInputElement, DateFieldProps>(function DateField(
  {
    label,
    optional,
    hint,
    hintIcon,
    error,
    warning,
    labelAction,
    className,
    inputClassName,
    id: givenId,
    type = "date",
    value: valueProp,
    defaultValue = "",
    onValueChange,
    onChange,
    onBlur,
    onFocus,
    onClick,
    onKeyDown,
    min,
    max,
    quickPicks,
    clearable,
    today: todayProp,
    disabled,
    readOnly,
    "aria-describedby": ariaDescribedBy,
    ...rest
  },
  ref,
) {
  const id = useFieldId(givenId);
  const inputRef = useRef<HTMLInputElement>(null);
  const controlRef = useRef<HTMLDivElement>(null);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);
  const [value, setValue] = useControllableValue(valueProp, defaultValue);
  const [focused, setFocused] = useState(false);
  /** The calendar under a date field: null when shut; `grid` when opened from the keyboard. */
  const [calendar, setCalendar] = useState<null | { grid: boolean }>(null);
  const calendarId = `${id}-calendar`;

  const isDate = type === "date";
  const show = (v: string) => (isDate ? displayDay(v) : displayTime(v));
  const rangeError = (v: string): string | undefined => {
    if (!v) return undefined;
    if (min && v < min) return `Choose ${show(min)} or later.`;
    if (max && v > max) return `Choose ${show(max)} or earlier.`;
    return undefined;
  };
  const validation = useBlurValidation(rangeError);
  const shownError = error ?? validation.message;
  const tone = fieldTone({ error: shownError, warning });
  const Icon = isDate ? Calendar : Clock;
  const editable = !disabled && !readOnly;
  const overlay = !focused && value !== "";
  const box = useInputBox(inputRef, overlay);

  const clientToday = useDhakaToday();
  const today = todayProp ?? clientToday;
  const picks =
    isDate && quickPicks ? (quickPicks === true ? (today ? defaultPicks(today) : []) : quickPicks) : [];
  const inRange = (v: string) => (!min || v >= min) && (!max || v <= max);

  const set = (next: string) => {
    setValue(next);
    onValueChange?.(next);
    validation.onChangeCheck(next);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    set(event.target.value);
    onChange?.(event);
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    setFocused(false);
    // Tabbing on to another field shuts the calendar; moving into it (keyboard) keeps it.
    const next = event.relatedTarget as Element | null;
    if (calendar && next && !next.closest(".bb-cal")) setCalendar(null);
    validation.onBlurCheck(event.target.value);
    onBlur?.(event);
  };

  const handleClick = (event: MouseEvent<HTMLInputElement>) => {
    if (editable) setCalendar((c) => c ?? { grid: false });
    onClick?.(event);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (editable && event.altKey && event.key === "ArrowDown") {
      event.preventDefault();
      setCalendar({ grid: true });
    } else if (calendar && event.key === "Escape") {
      // Shut the calendar only, not a dialog around the field.
      event.preventDefault();
      event.stopPropagation();
      setCalendar(null);
    }
    onKeyDown?.(event);
  };

  const closeCalendar = useCallback((returnFocus: boolean) => {
    setCalendar(null);
    if (returnFocus) inputRef.current?.focus();
  }, []);

  return (
    <Field
      htmlFor={id}
      label={label}
      optional={optional}
      hint={hint}
      hintIcon={hintIcon}
      error={shownError}
      warning={warning}
      labelAction={labelAction}
      className={className}
      data-empty={value === "" || undefined}
      extra={
        <>
          {/* No week strip under the field (it was Standard's): a click opens the month calendar instead. */}
          {picks.length > 0 || (clearable && editable) ? (
            <div className="bb-row gap-1.5" role="group" aria-label="Quick picks">
              {picks.map((pick) => {
                const selected = pick.value === value;
                return (
                  <button
                    key={pick.label}
                    type="button"
                    className={cx("bb-chip cursor-pointer", selected && "fui:bg-accent-soft fui:text-accent-text")}
                    aria-pressed={selected}
                    disabled={!editable || !inRange(pick.value)}
                    title={show(pick.value)}
                    onClick={() => set(pick.value)}
                  >
                    {pick.label}
                  </button>
                );
              })}
              {clearable && editable ? (
                <button type="button" className="bb-chip cursor-pointer" disabled={value === ""} onClick={() => set("")}>
                  <X className="bb-ico" aria-hidden />
                  {isDate ? "No date" : "No time"}
                </button>
              ) : null}
            </div>
          ) : null}
        </>
      }
    >
      <div
        ref={controlRef}
        className="bb-control relative"
        // Standard opens the month on the press anywhere in the well, the calendar icon included (the icon is not
        // part of the input, so a click on it never reached the input's own handler). Presses inside the open
        // calendar bubble here and change nothing.
        onPointerDown={(event) => {
          // FUI has no week strip and opens on the click as before.
          if (document.documentElement.dataset.theme === "fui") return;
          if (editable && event.button === 0 && (isDate || event.target === inputRef.current)) setCalendar((c) => c ?? { grid: false });
        }}
      >
        <Icon className="bb-ico" aria-hidden />
        <input
          aria-haspopup={editable ? "dialog" : undefined}
          aria-expanded={editable ? calendar !== null : undefined}
          aria-keyshortcuts={editable ? "Alt+ArrowDown" : undefined}
          ref={inputRef}
          id={id}
          className={cx(
            "bb-input [&::-webkit-calendar-picker-indicator]:hidden",
            inputToneClass(tone),
            overlay && "text-transparent",
            inputClassName,
          )}
          type={type}
          value={value}
          min={min}
          max={max}
          disabled={disabled}
          readOnly={readOnly}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={fieldDescribedBy(id, { error: shownError, warning, hint }, [ariaDescribedBy])}
          onChange={handleChange}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={handleBlur}
          onClick={handleClick}
          onKeyDown={handleKeyDown}
          {...rest}
        />
        {overlay ? (
          // The readable date drawn over the native field while it is not being edited.
          <span
            className={cx(
              "bb-input pointer-events-none absolute flex items-center border-transparent bg-transparent shadow-none",
              disabled && "opacity-(--opacity-disabled)",
            )}
            style={box}
            aria-hidden
          >
            {show(value)}
          </span>
        ) : null}
        {calendar && isDate && editable ? (
          <DateCalendar
            anchorRef={controlRef}
            value={/^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ""}
            min={min}
            max={max}
            today={today ?? dhakaDayKey(Date.now())}
            focusGrid={calendar.grid}
            clearable={!rest.required}
            onSelect={set}
            onClose={closeCalendar}
          />
        ) : null}
        {calendar && !isDate && editable ? (
          <TimeWheel
            anchorRef={controlRef}
            value={/^\d{2}:\d{2}$/.test(value) ? value : ""}
            focusWheel={calendar.grid}
            clearable={!rest.required}
            onSelect={set}
            onClose={closeCalendar}
          />
        ) : null}
      </div>
    </Field>
  );
});
