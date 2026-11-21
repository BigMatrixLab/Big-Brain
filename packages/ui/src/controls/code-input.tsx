import {
  forwardRef,
  Fragment,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { cx } from "../lib/cx";
import { useFieldId } from "../lib/use-id";
import { describedBy, FieldError, FieldHint, FieldOk, useMergedRef } from "./shared";

export interface CodeInputProps {
  /** Visible label for the group ("Enter the 6-digit code from your authenticator app"). */
  label: ReactNode;
  /** Number of digits. Six by default, split into two groups of three. */
  length?: number;
  value?: string;
  defaultValue?: string;
  /** Fires on every change with the digits typed so far. */
  onChange?: (value: string) => void;
  /** Fires once when the last digit arrives. Submit from here. */
  onComplete?: (code: string) => void;
  hint?: ReactNode;
  /**
   * Wrong code: the boxes clear, focus goes back to the first box and this
   * message shows. Say how many tries are left.
   */
  error?: ReactNode;
  /** Checking the code: spinner and `busyLabel`, boxes are read-only. */
  busy?: boolean;
  busyLabel?: ReactNode;
  /** Code accepted message. */
  success?: ReactNode;
  disabled?: boolean;
  autoFocus?: boolean;
  /** Form field name; the joined code is submitted under it. */
  name?: string;
  id?: string;
  /** Fallback links ("Use an email code instead", "Use a recovery code"). */
  fallback?: ReactNode;
  className?: string;
}

const isDigit = (key: string) => /^[0-9]$/.test(key);
const onlyDigits = (text: string) => text.replace(/\D/g, "");

function toDigits(value: string | undefined, length: number): string[] {
  const clean = onlyDigits(value ?? "").slice(0, length);
  return Array.from({ length }, (_, i) => clean[i] ?? "");
}

/**
 * Six boxes for a 2FA or email code. Typing moves on, Backspace moves back,
 * paste or phone autofill fills every box. The ref points at the first box.
 * Spec: design/components/standard/CodeInput.
 */
export const CodeInput = forwardRef<HTMLInputElement, CodeInputProps>(function CodeInput(
  {
    label,
    length = 6,
    value,
    defaultValue,
    onChange,
    onComplete,
    hint,
    error,
    busy = false,
    busyLabel = "Checking the code...",
    success,
    disabled = false,
    autoFocus,
    name,
    id,
    fallback,
    className,
  },
  ref,
) {
  const groupId = useFieldId(id);
  const [digits, setDigits] = useState(() => toDigits(value ?? defaultValue, length));
  const boxes = useRef<Array<HTMLInputElement | null>>([]);
  const setFirstRef = useMergedRef(ref, (node: HTMLInputElement | null) => {
    boxes.current[0] = node;
  });

  // Controlled: follow the parent when its value differs from what we hold.
  // Gaps (a cleared middle box) are kept locally, so they survive a round trip.
  const joined = digits.join("");
  if (value !== undefined && onlyDigits(value).slice(0, length) !== joined) {
    setDigits(toDigits(value, length));
  }

  // A new error clears the boxes and puts focus back in the first one.
  useEffect(() => {
    if (!error) return;
    setDigits(toDigits("", length));
    onChange?.("");
    boxes.current[0]?.focus();
    // Only a new error should clear, so callbacks are left out of the dependencies.
  }, [error, length]);

  const focusBox = (index: number) => {
    const box = boxes.current[Math.max(0, Math.min(length - 1, index))];
    box?.focus();
    box?.select();
  };

  const commit = (next: string[]) => {
    setDigits(next);
    const code = next.join("");
    onChange?.(code);
    if (code.length === length && next.every(Boolean)) onComplete?.(code);
  };

  /** Writes digits from `index` on and moves focus after the last one written. */
  const fillFrom = (index: number, text: string) => {
    const incoming = onlyDigits(text);
    if (!incoming) return;
    const start = incoming.length >= length ? 0 : index;
    const next = [...digits];
    let at = start;
    for (const d of incoming) {
      if (at >= length) break;
      next[at] = d;
      at += 1;
    }
    commit(next);
    focusBox(Math.min(at, length - 1));
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const { key } = event;
    if (isDigit(key)) {
      event.preventDefault();
      if (busy) return;
      const next = [...digits];
      next[index] = key;
      commit(next);
      if (index < length - 1) focusBox(index + 1);
      return;
    }
    switch (key) {
      case "Backspace": {
        event.preventDefault();
        if (busy) return;
        const next = [...digits];
        if (next[index]) {
          next[index] = "";
          commit(next);
        } else if (index > 0) {
          next[index - 1] = "";
          commit(next);
          focusBox(index - 1);
        }
        return;
      }
      case "Delete": {
        event.preventDefault();
        if (busy) return;
        const next = [...digits];
        next[index] = "";
        commit(next);
        return;
      }
      case "ArrowLeft":
        event.preventDefault();
        focusBox(index - 1);
        return;
      case "ArrowRight":
        event.preventDefault();
        focusBox(index + 1);
        return;
      case "Home":
        event.preventDefault();
        focusBox(0);
        return;
      case "End":
        event.preventDefault();
        focusBox(length - 1);
        return;
      default:
        // Ignore letters and symbols; leave Tab, Enter and the rest alone.
        if (key.length === 1) event.preventDefault();
    }
  };

  const onPaste = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    if (!busy) fillFrom(index, event.clipboardData.getData("text"));
  };

  /** Phones that skip keydown (autofill, some soft keyboards) land here. */
  const onInput = (index: number, raw: string) => {
    if (busy) return;
    const typed = onlyDigits(raw);
    const current = digits[index] ?? "";
    if (!typed) {
      if (current) commit(digits.map((d, i) => (i === index ? "" : d)));
      return;
    }
    if (typed.length === 2 && current && typed.includes(current)) {
      fillFrom(index, typed[0] === current ? typed.slice(1) : typed.slice(0, 1));
      return;
    }
    fillFrom(index, typed);
  };

  const labelId = `${groupId}-label`;
  const hintId = hint ? `${groupId}-hint` : undefined;
  const errorId = error ? `${groupId}-error` : undefined;
  const split = length === 6 ? 3 : -1;

  return (
    <div className={cx("bb-col bb-codewrap gap-2.5", className)}>
      <span className="bb-label" id={labelId}>
        {label}
      </span>
      <div
        className="bb-code"
        role="group"
        id={groupId}
        aria-labelledby={labelId}
        aria-describedby={describedBy(hintId, errorId)}
        aria-busy={busy || undefined}
      >
        {digits.map((digit, index) => (
          <Fragment key={index}>
            {index === split && <span className="bb-code__gap" aria-hidden />}
            {/* A box per digit, so Standard can draw the pulsing caret; FUI lays the input out directly. */}
            <span className="bb-code__cell fui:contents">
              <input
                ref={index === 0 ? setFirstRef : (node) => void (boxes.current[index] = node)}
                className={cx(
                  digit && "is-filled",
                  Boolean(error) && "border-danger focus:border-danger focus:shadow-(--ring-danger)",
                  "disabled:cursor-not-allowed disabled:opacity-(--opacity-disabled) read-only:cursor-progress",
                )}
                value={digit}
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={index === 0 ? "one-time-code" : "off"}
                autoFocus={index === 0 ? autoFocus : undefined}
                aria-label={`Digit ${index + 1} of ${length}`}
                aria-invalid={error ? true : undefined}
                disabled={disabled}
                readOnly={busy}
                onKeyDown={(event) => onKeyDown(index, event)}
                onPaste={(event) => onPaste(index, event)}
                onChange={(event) => onInput(index, event.currentTarget.value)}
                onFocus={(event) => event.currentTarget.select()}
              />
            </span>
          </Fragment>
        ))}
      </div>
      {name && <input type="hidden" name={name} value={joined} />}
      <div className="flex flex-col gap-1 empty:hidden">
        {busy ? (
          <span className="bb-field__hint items-center" role="status">
            <span className="bb-spin" aria-hidden />
            <span>{busyLabel}</span>
          </span>
        ) : error ? (
          <FieldError id={errorId} role="alert">
            {error}
          </FieldError>
        ) : success ? (
          <FieldOk role="status">{success}</FieldOk>
        ) : null}
        {hint && !busy && <FieldHint id={hintId}>{hint}</FieldHint>}
      </div>
      {fallback && <div className="bb-otherway flex justify-between gap-4">{fallback}</div>}
    </div>
  );
});
