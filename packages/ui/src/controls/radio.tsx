import {
  createContext,
  forwardRef,
  useContext,
  useState,
  type FieldsetHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "../lib/cx";
import { useFieldId } from "../lib/use-id";
import { choiceLayout, describedBy, disabledLook, FieldError, FieldHint, IconTile, type IconTone } from "./shared";

interface RadioGroupContextValue {
  name: string;
  value: string | undefined;
  select: (value: string) => void;
}

const RadioGroupContext = createContext<RadioGroupContextValue | null>(null);

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "children"> {
  value: string;
  label: ReactNode;
  /** One sentence of explanation. Turns the radio into a choice card. */
  description?: ReactNode;
  /** Icon tile for a choice card. */
  icon?: LucideIcon;
  tone?: IconTone;
}

/** Radio and radio choice card. Use inside a RadioGroup. Spec: design/components/standard/Radio. */
export const Radio = forwardRef<HTMLInputElement, RadioProps>(function Radio(
  { value, label, description, icon, tone = "accent", className, style, id, onChange, ...rest },
  ref,
) {
  const group = useContext(RadioGroupContext);
  const inputId = useFieldId(id);
  const card = description !== undefined || icon !== undefined;

  const input = (
    <input
      ref={ref}
      id={inputId}
      type="radio"
      value={value}
      className="disabled:cursor-not-allowed"
      {...(group ? { name: group.name, checked: group.value === value } : {})}
      {...rest}
      aria-labelledby={card ? `${inputId}-title` : rest["aria-labelledby"]}
      aria-describedby={describedBy(card && description !== undefined && `${inputId}-text`, rest["aria-describedby"])}
      onChange={(event) => {
        onChange?.(event);
        if (event.currentTarget.checked) group?.select(value);
      }}
    />
  );

  if (!card) {
    return (
      <label className={cx("bb-check", disabledLook, className)} style={style}>
        {input} {label}
      </label>
    );
  }
  return (
    <label className={cx("bb-choice", choiceLayout, disabledLook, className)} style={style}>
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
  );
});

export interface RadioGroupProps
  extends Omit<FieldsetHTMLAttributes<HTMLFieldSetElement>, "onChange" | "defaultValue" | "children"> {
  /** Visible group label, rendered as the fieldset legend. */
  legend: ReactNode;
  value?: string;
  /** Start with a safe default chosen whenever one exists. */
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Shared input name. Generated when left out. */
  name?: string;
  required?: boolean;
  hint?: ReactNode;
  error?: ReactNode;
  /** Vertical (default) stacks options; horizontal lays them in a wrapping row. */
  orientation?: "vertical" | "horizontal";
  children: ReactNode;
}

/**
 * A fieldset with a legend. Native radios sharing a name give arrow-key
 * movement and a single tab stop. Spec: design/components/standard/Radio.
 */
export const RadioGroup = forwardRef<HTMLFieldSetElement, RadioGroupProps>(function RadioGroup(
  { legend, value, defaultValue, onValueChange, name, required, hint, error, orientation = "vertical", className, id, children, ...rest },
  ref,
) {
  const groupId = useFieldId(id);
  const [inner, setInner] = useState(defaultValue);
  const current = value !== undefined ? value : inner;
  const hintId = hint ? `${groupId}-hint` : undefined;
  const errorId = error ? `${groupId}-error` : undefined;

  const context: RadioGroupContextValue = {
    name: name ?? groupId,
    value: current,
    select: (next) => {
      if (value === undefined) setInner(next);
      onValueChange?.(next);
    },
  };

  return (
    <fieldset
      ref={ref}
      id={groupId}
      role="radiogroup"
      className={cx("m-0 min-w-0 border-0 p-0", className)}
      {...rest}
      aria-labelledby={`${groupId}-legend`}
      aria-describedby={describedBy(hintId, errorId, rest["aria-describedby"])}
      aria-invalid={error ? true : undefined}
      aria-required={required || undefined}
    >
      <legend id={`${groupId}-legend`} className="bb-label mb-2.5 p-0">
        {legend}
      </legend>
      <RadioGroupContext.Provider value={context}>
        <div className={orientation === "horizontal" ? "bb-row" : "bb-col"}>{children}</div>
      </RadioGroupContext.Provider>
      {(hint || error) && (
        <div className="mt-2 flex flex-col gap-1">
          {hint && <FieldHint id={hintId}>{hint}</FieldHint>}
          {error && <FieldError id={errorId}>{error}</FieldError>}
        </div>
      )}
    </fieldset>
  );
});
