"use client";

import { useId, useRef, type ClipboardEvent, type KeyboardEvent, type RefObject } from "react";
import { CircleAlert } from "lucide-react";
import { cx } from "@big-brain/ui";

const clean = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");

export interface RecoveryCodeBoxesProps {
  /** The code as typed, without the dash: up to 8 letters and numbers. */
  value: string;
  onValueChange: (value: string) => void;
  /** Fires once the eighth character arrives. */
  onComplete?: (code: string) => void;
  error?: string;
  busy?: boolean;
  busyLabel?: string;
  autoFocus?: boolean;
  /** Points at the first box, so the page can focus it. */
  inputRef?: RefObject<HTMLInputElement | null>;
}

/**
 * A recovery code (ABCD-EFGH) in two boxes of four, styled like the 6-digit
 * code boxes. Typing moves on to the second box; Backspace in an empty second
 * box goes back; pasting the whole code fills both. Looks: `.bb-code--recovery`.
 */
export function RecoveryCodeBoxes({ value, onValueChange, onComplete, error, busy = false, busyLabel = "Checking the code...", autoFocus, inputRef }: RecoveryCodeBoxesProps) {
  const id = useId();
  const second = useRef<HTMLInputElement>(null);
  const first = value.slice(0, 4);
  const last = value.slice(4, 8);

  const set = (next: string) => {
    const code = clean(next).slice(0, 8);
    onValueChange(code);
    if (code.length === 8 && code !== value) onComplete?.(code);
    return code;
  };

  const onFirst = (raw: string) => {
    const code = set(clean(raw).length > 4 ? raw : clean(raw) + last);
    if (clean(raw).length >= 4 && code.length >= 4) second.current?.focus();
  };
  const onSecond = (raw: string) => set(first + raw);

  const onSecondKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !last) {
      event.preventDefault();
      set(first.slice(0, -1));
      inputRef?.current?.focus();
    }
  };
  // A pasted full code fills both boxes, wherever it is pasted.
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = clean(event.clipboardData.getData("text"));
    if (text.length < 5) return;
    event.preventDefault();
    set(text);
    second.current?.focus();
  };

  const labelId = `${id}-label`;
  const messageId = `${id}-message`;
  const box = (props: { ref?: RefObject<HTMLInputElement | null>; value: string; index: 1 | 2; onChange: (v: string) => void; onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void }) => (
    <input
      ref={props.ref}
      className={cx(props.value && "is-filled", error && "is-error")}
      // Wide enough for four characters in every theme, even with stale theme CSS cached.
      style={{ width: 96, letterSpacing: "0.08em", textTransform: "uppercase" }}
      value={props.value}
      maxLength={props.index === 1 ? 9 : 4}
      autoComplete="off"
      autoCapitalize="characters"
      spellCheck={false}
      autoFocus={props.index === 1 ? autoFocus : undefined}
      aria-label={`Characters ${props.index === 1 ? "1 to 4" : "5 to 8"} of 8`}
      aria-invalid={error ? true : undefined}
      aria-describedby={error || busy ? messageId : undefined}
      readOnly={busy}
      onChange={(event) => props.onChange(event.currentTarget.value)}
      onKeyDown={props.onKeyDown}
      onPaste={onPaste}
      onFocus={(event) => event.currentTarget.select()}
    />
  );

  return (
    <div className="bb-col items-center gap-2.5">
      <span className="bb-label" id={labelId}>
        8-digit code
      </span>
      <div className="bb-code bb-code--recovery" role="group" aria-labelledby={labelId} aria-busy={busy || undefined}>
        {box({ ref: inputRef, value: first, index: 1, onChange: onFirst })}
        {/* A drawn dash, so it sits at the boxes' middle in any font. */}
        <span className="bb-code__dash" aria-hidden style={{ display: "block", flex: "none", alignSelf: "center", width: 10, height: 2, background: "var(--text-label)" }} />
        {box({ ref: second, value: last, index: 2, onChange: onSecond, onKeyDown: onSecondKey })}
      </div>
      {busy ? (
        <span id={messageId} className="bb-field__hint items-center" role="status">
          <span className="bb-spin" aria-hidden />
          <span>{busyLabel}</span>
        </span>
      ) : error ? (
        <span id={messageId} role="alert" className="bb-field__error flex items-start gap-1.5">
          <CircleAlert className="bb-ico" aria-hidden />
          <span>{error}</span>
        </span>
      ) : null}
    </div>
  );
}
