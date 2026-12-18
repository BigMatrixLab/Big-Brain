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
  type ReactNode,
} from "react";
import { Wallet } from "lucide-react";
import { currencySymbol, DEFAULT_CURRENCY, formatMoney, formatTaka, parseTaka } from "@big-brain/shared";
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
  /** ISO 4217 code of the money, "BDT" by default. Other currencies group by thousands and show no amount in words. */
  currency?: string;
  /** A control before the amount, such as a currency picker. */
  leading?: ReactNode;
}

const ONE_LAKH_POISHA = 1_00_000 * 100;

/** 1,25,000 grouping for a run of digits (1,250,000 when `western`), without converting to a number. */
function groupDigits(digits: string, western = false): string {
  if (digits.length <= 3) return digits;
  if (western) return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${last3}`;
}

/** Keeps digits, one point and (optionally) a leading minus, grouped as people type. */
function groupAsTyped(raw: string, allowNegative: boolean, western = false): string {
  const negative = allowNegative && raw.trim().startsWith("-");
  const cleaned = raw.replace(/[^\d.]/g, "");
  const dot = cleaned.indexOf(".");
  const whole = (dot === -1 ? cleaned : cleaned.slice(0, dot)).replace(/^0+(?=\d)/, "");
  const fraction = dot === -1 ? null : cleaned.slice(dot + 1).replace(/\./g, "");
  const wholeOut = whole === "" && fraction !== null ? "0" : groupDigits(whole, western);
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

function formatInput(poisha: number | null | undefined, western = false): string {
  if (poisha === null || poisha === undefined) return "";
  const lakh = formatTaka(poisha, { symbol: false });
  if (!western) return lakh;
  const [whole = "", fraction = ""] = lakh.replace(/^-/, "").split(".");
  return `${poisha < 0 ? "-" : ""}${groupDigits(whole.replace(/,/g, ""), true)}.${fraction}`;
}

/** "৳1,80,000" for whole taka, "৳1,80,000.50" otherwise; other currencies show both decimals. */
function formatShort(poisha: number, currency: string): string {
  return currency === DEFAULT_CURRENCY ? formatTaka(poisha, { decimals: poisha % 100 !== 0 }) : formatMoney(poisha, currency);
}

function formatError(text: string, currency: string): string | undefined {
  if (text.trim() === "") return undefined;
  if (parseTyped(text) !== null) return undefined;
  const fraction = text.split(".")[1];
  if (fraction !== undefined && fraction.length > 2) return "Use at most two decimal places, like 1,250.50.";
  return currency === DEFAULT_CURRENCY ? "Enter an amount in taka, like 1,25,000." : "Enter an amount, like 1,250,000.";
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
    currency = DEFAULT_CURRENCY,
    leading,
    "aria-describedby": ariaDescribedBy,
    ...rest
  },
  ref,
) {
  const id = useFieldId(givenId);
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);

  // Taka groups the South Asian way (1,25,000); every other currency by thousands (125,000).
  const western = currency !== DEFAULT_CURRENCY;
  const [text, setText] = useState(() => formatInput(valueProp !== undefined ? valueProp : defaultValue, western));
  const pendingCaret = useRef<number | null>(null);

  // Follow the controlled value when it changes from outside.
  useEffect(() => {
    if (valueProp === undefined) return;
    setText((current) => (parseTyped(current) === valueProp ? current : formatInput(valueProp, western)));
  }, [valueProp, western]);

  // A different currency regroups what is typed: 1,25,000 becomes 125,000.
  useEffect(() => {
    setText((current) => {
      const parsed = parseTyped(current);
      return parsed === null ? current : formatInput(parsed, western);
    });
  }, [western]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (el && pendingCaret.current !== null && document.activeElement === el) {
      el.setSelectionRange(pendingCaret.current, pendingCaret.current);
    }
    pendingCaret.current = null;
  }, [text]);

  const check = (current: string) => formatError(current, currency) ?? validate?.(parseTyped(current));
  const validation = useBlurValidation(check);

  const poisha = parseTyped(text);
  const shownError = error ?? validation.message;
  const over = remaining && poisha !== null && poisha > remaining.poisha ? poisha - remaining.poisha : 0;
  const shownWarning =
    warning ??
    (over > 0 && remaining
      ? `This is ${formatShort(over, currency)} over ${remaining.head}.${overBudgetNote ? ` ${overBudgetNote}` : ""}`
      : undefined);
  const shownHint = hint ?? (remaining ? `${remaining.head} has ${formatShort(remaining.poisha, currency)} left.` : undefined);
  const tone = fieldTone({ error: shownError, warning: shownWarning });
  const words =
    wordsFrom !== false && !western && poisha !== null && Math.abs(poisha) >= wordsFrom ? amountInWords(poisha) : undefined;
  // Share of the head's remaining money this amount uses, for the Standard budget bar.
  const used = remaining && remaining.poisha > 0 && poisha !== null ? Math.max(0, Math.min(1, poisha / remaining.poisha)) : 0;

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const raw = event.target.value;
    const caret = event.target.selectionStart ?? raw.length;
    const next = groupAsTyped(raw, allowNegative, western);
    pendingCaret.current = caretAfter(next, countSignificant(raw, caret));
    setText(next);
    onValueChange?.(parseTyped(next));
    validation.onChangeCheck(next);
    onChange?.(event);
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    const parsed = parseTyped(text);
    if (parsed !== null) setText(formatInput(parsed, western));
    validation.onBlurCheck(text);
    onBlur?.(event);
  };

  return (
    <Field
      htmlFor={id}
      label={
        <>
          {label}
          <span className="bb-sr"> in {western ? currency : "taka"}</span>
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
      <div className={leading ? "bb-moneyrow" : undefined}>
      {leading}
      <div className="bb-affix">
        <span className="bb-moneyfield__cur fui:hidden" aria-hidden>
          {currency}
        </span>
        <span className="bb-affix__pre" aria-hidden>
          {currencySymbol(currency)}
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
      </div>
    </Field>
  );
});
