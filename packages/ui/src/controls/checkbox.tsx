import { forwardRef, useEffect, useRef, type InputHTMLAttributes, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "../lib/cx";
import { useFieldId } from "../lib/use-id";
import { choiceLayout, describedBy, disabledLook, FieldError, FieldHint, IconTile, useMergedRef, type IconTone } from "./shared";

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "children"> {
  /** States the "on" meaning ("Email me a copy"), never a negative. */
  label: ReactNode;
  /** One sentence of explanation. Turns the checkbox into a choice card. */
  description?: ReactNode;
  /** Icon tile for a choice card. */
  icon?: LucideIcon;
  tone?: IconTone;
  /** Some but not all children are checked: shows a dash and sets aria-checked="mixed". */
  indeterminate?: boolean;
  hint?: ReactNode;
  /** Says how to fix it. Sets aria-invalid. */
  error?: ReactNode;
  onCheckedChange?: (checked: boolean) => void;
}

/**
 * The theme CSS has no indeterminate rule yet. This draws the dash from the
 * same ::before shape and tokens (reported as a design-system gap).
 */
const indeterminateLook =
  "indeterminate:border-accent indeterminate:bg-accent indeterminate:before:transform-none indeterminate:before:[clip-path:inset(40%_0)]";

/** Checkbox and checkbox choice card. Spec: design/components/standard/Checkbox. */
export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { label, description, icon, tone = "accent", indeterminate = false, hint, error, onCheckedChange, onChange, className, id, style, ...rest },
  ref,
) {
  const inputId = useFieldId(id);
  const local = useRef<HTMLInputElement>(null);
  const setRef = useMergedRef(ref, local);
  const card = description !== undefined || icon !== undefined;
  const hintId = hint ? `${inputId}-hint` : undefined;
  const errorId = error ? `${inputId}-error` : undefined;

  useEffect(() => {
    if (local.current) local.current.indeterminate = indeterminate;
  }, [indeterminate]);

  const input = (
    <input
      ref={setRef}
      id={inputId}
      type="checkbox"
      className={cx(indeterminateLook, "disabled:cursor-not-allowed")}
      {...rest}
      aria-checked={indeterminate ? "mixed" : rest["aria-checked"]}
      aria-invalid={error ? true : rest["aria-invalid"]}
      aria-labelledby={card ? `${inputId}-title` : rest["aria-labelledby"]}
      aria-describedby={describedBy(card && description !== undefined && `${inputId}-text`, hintId, errorId, rest["aria-describedby"])}
      onChange={(event) => {
        onChange?.(event);
        onCheckedChange?.(event.currentTarget.checked);
      }}
    />
  );

  const control = card ? (
    <label className={cx("bb-choice", choiceLayout, disabledLook, !hint && !error && className)} style={hint || error ? undefined : style}>
      <span className="bb-check">{input}</span>
      {icon && <IconTile icon={icon} tone={tone} size="sm" />}
      <span className="bb-choice__body flex-1">
        <span className="bb-choice__title" id={`${inputId}-title`}>
          {label}
        </span>
        {description !== undefined && (
          <>
            <br />
            <span className="bb-choice__text" id={`${inputId}-text`}>
              {description}
            </span>
          </>
        )}
      </span>
    </label>
  ) : (
    <label className={cx("bb-check", disabledLook, !hint && !error && className)} style={hint || error ? undefined : style}>
      {input} {label}
    </label>
  );

  if (!hint && !error) return control;
  return (
    <div className={cx("flex flex-col gap-1", className)} style={style}>
      {control}
      <div className={cx("flex flex-col gap-1", !card && "pl-6.5")}>
        {hint && <FieldHint id={hintId}>{hint}</FieldHint>}
        {error && <FieldError id={errorId}>{error}</FieldError>}
      </div>
    </div>
  );
});
