import type { HTMLAttributes, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import { cx } from "../lib/cx";

/** Props every labelled field shares (TextField, TextArea, Select, MoneyField, DateField). */
export interface FieldBaseProps {
  /** Visible label. Always shown; placeholders are examples, never labels. */
  label: ReactNode;
  /** Adds "(optional)" after the label. Required fields are not starred. */
  optional?: boolean;
  /** Help text under the field. Hidden while an error shows. */
  hint?: ReactNode;
  /** Icon before the hint. Defaults to Info; pass null for none. */
  hintIcon?: LucideIcon | null;
  /** Error text that says how to fix it. Sets aria-invalid on the control. */
  error?: ReactNode;
  /** Indigo warning (for example over budget). Shown in place of the hint. */
  warning?: ReactNode;
  /** Success text, only where it reassures ("Looks good."). */
  success?: ReactNode;
  /** Something on the right of the label row, such as a "Forgot password?" link. */
  labelAction?: ReactNode;
  /** Class for the outer `bb-field` wrapper (width, margins). */
  className?: string;
}

export interface FieldIds {
  id: string;
  hintId: string;
  messageId: string;
  countId: string;
}

export function fieldIds(id: string): FieldIds {
  return { id, hintId: `${id}-hint`, messageId: `${id}-msg`, countId: `${id}-count` };
}

/** Space-separated aria-describedby from the parts that are shown. */
export function describedBy(...ids: Array<string | false | null | undefined>): string | undefined {
  const joined = ids.filter(Boolean).join(" ");
  return joined || undefined;
}

export type FieldTone = "default" | "error" | "warning" | "success";

export function fieldTone(props: Pick<FieldBaseProps, "error" | "warning" | "success">): FieldTone {
  if (props.error) return "error";
  if (props.warning) return "warning";
  if (props.success) return "success";
  return "default";
}

export interface FieldProps extends FieldBaseProps, Omit<HTMLAttributes<HTMLDivElement>, "className"> {
  /** Id of the control; the label points at it. */
  htmlFor: string;
  /** Counter on the label row ("18 / 80"). */
  count?: ReactNode;
  /** Tone for the counter: warning at 90% of a limit, error past it. */
  countTone?: "default" | "warning" | "error";
  /** Extra line under the control and before the message (for example "Caps Lock is on"). */
  extra?: ReactNode;
  /** Extra line after the message ("Saved 10:41", amount in words). */
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Label, control, hint and message, in the `bb-field` structure the previews
 * share (TextField, TextArea, Select, MoneyField, DateField).
 * Ids: hint `${htmlFor}-hint`, message `${htmlFor}-msg`, counter `${htmlFor}-count`.
 */
export function Field({
  label,
  optional,
  hint,
  hintIcon = Info,
  error,
  warning,
  success,
  labelAction,
  className,
  htmlFor,
  count,
  countTone = "default",
  extra,
  footer,
  children,
  ...rest
}: FieldProps) {
  const ids = fieldIds(htmlFor);
  const HintIcon = hintIcon;
  const labelEl = (
    <label className="bb-label" htmlFor={htmlFor}>
      {label}
      {optional ? (
        <>
          {" "}
          <span className="bb-field__opt">(optional)</span>
        </>
      ) : null}
    </label>
  );
  const hasLabelRow = count !== undefined || labelAction !== undefined;
  return (
    // bb-field--well: Standard draws the label inside a filled well (v4/forms.css); FUI has no rule for it.
    <div className={cx("bb-field bb-field--well", className)} {...rest}>
      {hasLabelRow ? (
        <div className="bb-field__labelrow">
          {labelEl}
          {count !== undefined ? (
            <span
              id={ids.countId}
              className={cx(
                "bb-field__count",
                countTone === "warning" && "text-attention",
                countTone === "error" && "text-danger",
              )}
            >
              {count}
            </span>
          ) : null}
          {labelAction}
        </div>
      ) : (
        labelEl
      )}
      {children}
      {extra}
      {error ? (
        <span className="bb-field__error" id={ids.messageId}>
          <CircleAlert className="bb-ico" aria-hidden />
          {error}
        </span>
      ) : warning ? (
        <span className="bb-field__hint text-attention" id={ids.messageId}>
          <TriangleAlert className="bb-ico" aria-hidden />
          {warning}
        </span>
      ) : success ? (
        <span className="bb-field__ok" id={ids.messageId}>
          <CircleCheck className="bb-ico" aria-hidden />
          {success}
        </span>
      ) : hint ? (
        <span className="bb-field__hint" id={ids.hintId}>
          {HintIcon ? <HintIcon className="bb-ico" aria-hidden /> : null}
          {hint}
        </span>
      ) : null}
      {footer}
    </div>
  );
}

/** aria-describedby for a control inside `Field`, matching what Field renders. */
export function fieldDescribedBy(
  id: string,
  props: Pick<FieldBaseProps, "error" | "warning" | "success" | "hint">,
  extra: Array<string | false | null | undefined> = [],
): string | undefined {
  const ids = fieldIds(id);
  const message = props.error || props.warning || props.success ? ids.messageId : props.hint ? ids.hintId : undefined;
  return describedBy(message, ...extra);
}

/** Input class for a tone. Warning has no theme class, so it uses the token border. */
export function inputToneClass(tone: FieldTone): string | undefined {
  if (tone === "error") return "bb-input--error";
  if (tone === "success") return "bb-input--ok";
  if (tone === "warning") return "border-attention";
  return undefined;
}
