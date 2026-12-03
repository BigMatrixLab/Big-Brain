import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type InputHTMLAttributes,
} from "react";
import { Wallet } from "lucide-react";
import { formatTaka, parseTaka } from "@big-brain/shared";
import { cx } from "../lib/cx";
import { useFieldId } from "../lib/use-id";
import { Field, fieldDescribedBy, fieldTone, inputToneClass, type FieldBaseProps } from "./field";
import { amountInWords } from "./money-words";
import { useBlurValidation } from "./use-controllable";

export interface BudgetRemaining {
  /** Name of the budget head, for example "Equipment". */
  head: string;
  /** What is left in the head, in poisha. */
  poisha: number;
}

export interface MoneyFieldProps
  extends Omit<FieldBaseProps, "success">,
    Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "value" | "defaultValue" | "type" | "size"> {
  /** Amount in integer poisha; null when empty. */
  value?: number | null;
  defaultValue?: number | null;
  /** Integer poisha on every change; null while empty or not a valid amount. */
  onValueChange?: (poisha: number | null) => void;
  /** Shows "Equipment has ৳1,80,000 left." and warns in indigo once the amount goes over. */
  remaining?: BudgetRemaining;
  /** Added to the over-budget warning, for example "A Superadmin must approve." */
  overBudgetNote?: string;
  /** Show the amount in words from this many poisha up. Default 1 lakh taka; false to hide. */
  wordsFrom?: number | false;
  /** Allow a leading minus (refunds, adjustments). Default false. */
  allowNegative?: boolean;
  /** Extra check on blur, given the parsed poisha. Return how to fix it, or undefined. */
  validate?: (poisha: number | null) => string | undefined;
  /** Class for the `<input>` itself. `className` goes on the field wrapper. */
  inputClassName?: string;
}

const ONE_LAKH_POISHA = 1_00_000 * 100;

/** 1,25,000 grouping for a run of digits, without converting to a number. */
function groupDigits(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}`;
}

/** Keeps digits, one point and (optionally) a leading minus, grouped as people type. */
function groupAsTyped(raw: string, allowNegative: boolean): string {
  const negative = allowNegative && raw.trim().startsWith("-");
  const cleaned = raw.replace(/[^\d.]/g, "");
  const dot = cleaned.indexOf(".");
  const whole = (dot === -1 ? cleaned : cleaned.slice(0, dot)).replace(/^0+(?=\d)/, "");
  const fraction = dot === -1 ? null : cleaned.slice(dot + 1).replace(/\./g, "");
  const wholeOut = whole === "" && fraction !== null ? "0" : groupDigits(whole);
  return `${negative ? "-" : ""}${wholeOut}${fraction !== null ? `.${fraction}` : ""}`;
}

const SIGNIFICANT = /[\d.-]/;

function countSignificant(text: string, end: number): number {
  let n = 0;
  for (let i = 0; i < end && i < text.length; i++) if (SIGNIFICANT.test(text.charAt(i))) n++;
  return n;
}

function caretAfter(text: string, significant: number): number {
  if (significant === 0) return 0;
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    if (SIGNIFICANT.test(text.charAt(i))) n++;
    if (n === significant) return i + 1;
  }
  return text.length;
}

/** parseTaka, but "1,250." (a point still being typed) counts as 1,250. */
function parseTyped(text: string): number | null {
  return parseTaka(text.replace(/\.$/, ""));
}

function formatInput(poisha: number | null | undefined): string {
  return poisha === null || poisha === undefined ? "" : formatTaka(poisha, { symbol: false });
}

/** "৳1,80,000" for whole taka, "৳1,80,000.50" otherwise. */
function formatShort(poisha: number): string {
  return formatTaka(poisha, { decimals: poisha % 100 !== 0 });
}

function formatError(text: string): string | undefined {
  if (text.trim() === "") return undefined;
  if (parseTyped(text) !== null) return undefined;
  const fraction = text.split(".")[1];
  if (fraction !== undefined && fraction.length > 2) return "Use at most two decimal places, like 1,250.50.";
  return "Enter an amount in taka, like 1,25,000.";
}

/**
 * Amount in taka with lakh grouping, stored as integer poisha. Groups digits as
 * people type, accepts pasted amounts with or without commas, never rounds, and
 * shows two decimals once the person leaves the field.
 * Spec: design/components/standard/MoneyField.
 */
export const MoneyField = forwardRef<HTMLInputElement, MoneyFieldProps>(function MoneyField(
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
    value: valueProp,
    defaultValue = null,
    onValueChange,
    onChange,
    onBlur,
    remaining,
    overBudgetNote,
    wordsFrom = ONE_LAKH_POISHA,
    allowNegative = false,
    validate,
    placeholder = "0.00",
    "aria-describedby": ariaDescribedBy,
    ...rest
  },
  ref,
) {
  const id = useFieldId(givenId);
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);

  const [text, setText] = useState(() => formatInput(valueProp !== undefined ? valueProp : defaultValue));
  const pendingCaret = useRef<number | null>(null);

  // Follow the controlled value when it changes from outside.
  useEffect(() => {
    if (valueProp === undefined) return;
    setText((current) => (parseTyped(current) === valueProp ? current : formatInput(valueProp)));
  }, [valueProp]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (el && pendingCaret.current !== null && document.activeElement === el) {
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
    }
    pendingCaret.current = null;
  }, [text]);

  const check = (current: string) => formatError(current) ?? validate?.(parseTyped(current));
  const validation = useBlurValidation(check);

  const poisha = parseTyped(text);
  const shownError = error ?? validation.message;
  const over = remaining && poisha !== null && poisha > remaining.poisha ? poisha - remaining.poisha : 0;
  const shownWarning =
    warning ??
    (over > 0 && remaining
      ? `This is ${formatShort(over)} over ${remaining.head}.${overBudgetNote ? ` ${overBudgetNote}` : ""}`
      : undefined);
  const shownHint = hint ?? (remaining ? `${remaining.head} has ${formatShort(remaining.poisha)} left.` : undefined);
  const tone = fieldTone({ error: shownError, warning: shownWarning });
  const words =
    wordsFrom !== false && poisha !== null && Math.abs(poisha) >= wordsFrom ? amountInWords(poisha) : undefined;
  // Share of the head's remaining money this amount uses, for the Standard budget bar.
  const used = remaining && remaining.poisha > 0 && poisha !== null ? Math.max(0, Math.min(1, poisha / remaining.poisha)) : 0;

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    const caret = event.target.selectionStart ?? raw.length;
    const next = groupAsTyped(raw, allowNegative);
    pendingCaret.current = caretAfter(next, countSignificant(raw, caret));
    setText(next);
    onValueChange?.(parseTyped(next));
    validation.onChangeCheck(next);
    onChange?.(event);
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    const parsed = parseTyped(text);
    if (parsed !== null) setText(formatInput(parsed));
    validation.onBlurCheck(text);
    onBlur?.(event);
  };

  return (
    <Field
      htmlFor={id}
      label={
        <>
          {label}
          <span className="bb-sr"> in taka</span>
        </>
      }
      optional={optional}
      hint={shownHint}
      hintIcon={hintIcon !== undefined ? hintIcon : remaining ? Wallet : undefined}
      error={shownError}
      warning={shownWarning}
      labelAction={labelAction}
      className={cx("bb-moneyfield", className)}
      extra={
        remaining ? (
          // Standard only: how much of what is left this amount takes. The hint says it in words.
          <span className="bb-moneyfield__bar fui:hidden" aria-hidden>
            <span className={over > 0 ? "is-over" : undefined} style={over > 0 ? undefined : { width: `${used * 100}%` }} />
          </span>
        ) : null
      }
      footer={words ? <span className="bb-field__hint bb-moneyfield__words">{words}</span> : null}
    >
      <div className="bb-affix">
        <span className="bb-moneyfield__cur fui:hidden" aria-hidden>
          BDT
        </span>
        <span className="bb-affix__pre" aria-hidden>
          ৳
        </span>
        <input
          ref={inputRef}
          id={id}
          className={cx("bb-input", inputToneClass(tone), inputClassName)}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder={placeholder}
          value={text}
          aria-invalid={shownError ? true : undefined}
          aria-describedby={fieldDescribedBy(id, { error: shownError, warning: shownWarning, hint: shownHint }, [
            ariaDescribedBy,
          ])}
          onChange={handleChange}
          onBlur={handleBlur}
          {...rest}
        />
      </div>
    </Field>
  );
});
