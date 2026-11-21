import { forwardRef, type SelectHTMLAttributes } from "react";
import type { LucideIcon } from "lucide-react";
import { cx } from "../lib/cx";
import { useFieldId } from "../lib/use-id";
import { Field, fieldDescribedBy, fieldTone, type FieldBaseProps } from "./field";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends Omit<FieldBaseProps, "success">,
    Omit<SelectHTMLAttributes<HTMLSelectElement>, "className" | "multiple"> {
  /** Options to list. Or pass `<option>` children. */
  options?: SelectOption[];
  /** First option with an empty value, such as "Choose a budget head". */
  placeholder?: string;
  /** Leading Lucide icon for the current value. */
  icon?: LucideIcon;
  /** Class for the `<select>` itself. `className` goes on the field wrapper. */
  selectClassName?: string;
}

/**
 * One choice from six to 15 options, on a native select.
 * Fewer options: use Radio or SegmentedControl. More: a searchable Menu.
 * Spec: design/components/standard/Select.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    label,
    optional,
    hint,
    hintIcon,
    error,
    warning,
    labelAction,
    className,
    selectClassName,
    id: givenId,
    options,
    placeholder,
    icon: Icon,
    children,
    "aria-describedby": ariaDescribedBy,
    ...rest
  },
  ref,
) {
  const id = useFieldId(givenId);
  const tone = fieldTone({ error, warning });
  return (
    <Field
      htmlFor={id}
      label={label}
      optional={optional}
      hint={hint}
      hintIcon={hintIcon}
      error={error}
      warning={warning}
      labelAction={labelAction}
      className={className}
    >
      <div className={cx("bb-select", Icon && "bb-control")}>
        {Icon ? <Icon className="bb-ico" aria-hidden /> : null}
        <select
          ref={ref}
          id={id}
          className={cx(
            // Themes only dim disabled `.bb-input`; use the same token here.
            "disabled:opacity-(--opacity-disabled)",
            Icon && "fui:pl-[38px]",
            // `.bb-select select` sets its own border, so the tone uses the token border.
            tone === "error" && "bb-input--error border-danger",
            tone === "warning" && "border-attention",
            selectClassName,
          )}
          aria-invalid={error ? true : undefined}
          aria-describedby={fieldDescribedBy(id, { error, warning, hint }, [ariaDescribedBy])}
          {...rest}
        >
          {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
          {options?.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
          {children}
        </select>
      </div>
    </Field>
  );
});
