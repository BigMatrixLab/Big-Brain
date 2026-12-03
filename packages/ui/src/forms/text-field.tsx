import {
  forwardRef,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type FocusEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from "react";
import type { LucideIcon } from "lucide-react";
import { Eye, EyeOff, TriangleAlert, X } from "lucide-react";
import { cx } from "../lib/cx";
import { useFieldId } from "../lib/use-id";
import { Field, fieldDescribedBy, fieldIds, fieldTone, inputToneClass, type FieldBaseProps } from "./field";
import { useBlurValidation, useControllableValue } from "./use-controllable";

export interface TextFieldProps
  extends FieldBaseProps,
    Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "value" | "defaultValue" | "size"> {
  value?: string;
  defaultValue?: string;
  /** Called with the new text on every change, and with "" when cleared. */
  onValueChange?: (value: string) => void;
  /** Leading Lucide icon in grey. */
  icon?: LucideIcon;
  /** Shows a Clear button while there is text. */
  clearable?: boolean;
  /** Accessible name of the clear button. Default "Clear". */
  clearLabel?: string;
  /** Shows "18 / 80" on the label row. Needs `maxLength`. */
  showCount?: boolean;
  /**
   * Runs when the person leaves the field, then on every change while an error
   * shows. Return the fix ("Enter an email ending in @big-matrix.com") or undefined.
   */
  validate?: (value: string) => string | undefined;
  /** Class for the `<input>` itself. `className` goes on the field wrapper. */
  inputClassName?: string;
}

/**
 * Single-line text input with label, icon, hint and validation.
 * `type="password"` adds a show/hide button and a Caps Lock warning.
 * Spec: design/components/standard/TextField (password parts from SignIn).
 */
export const TextField = forwardRef<HTMLInputElement, TextFieldProps>(function TextField(
  {
    label,
    optional,
    hint,
    hintIcon,
    error,
    warning,
    success,
    labelAction,
    className,
    inputClassName,
    id: givenId,
    value: valueProp,
    defaultValue = "",
    onValueChange,
    onChange,
    onBlur,
    onKeyDown,
    onKeyUp,
    icon: Icon,
    clearable,
    clearLabel = "Clear",
    showCount,
    validate,
    type = "text",
    maxLength,
    disabled,
    readOnly,
    "aria-describedby": ariaDescribedBy,
    ...rest
  },
  ref,
) {
  const id = useFieldId(givenId);
  const ids = fieldIds(id);
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);

  const [value, setValue] = useControllableValue(valueProp, defaultValue);
  const validation = useBlurValidation(validate);
  const [revealed, setRevealed] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const isPassword = type === "password";
  const shownError = error ?? validation.message;
  const tone = fieldTone({ error: shownError, warning, success });
  const editable = !disabled && !readOnly;
  const showClear = clearable && editable && value.length > 0;
  const hasEndAction = isPassword || showClear;
  // Keep the wrapper stable while typing so the input is never remounted.
  const wrapped = Boolean(Icon) || isPassword || Boolean(clearable);
  const counting = showCount && maxLength !== undefined;

  const change = (next: string) => {
    setValue(next);
    onValueChange?.(next);
    validation.onChangeCheck(next);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    change(event.target.value);
    onChange?.(event);
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>) => {
    validation.onBlurCheck(event.target.value);
    setCapsLock(false);
    onBlur?.(event);
  };

  const trackCaps = (event: KeyboardEvent<HTMLInputElement>) => {
    if (isPassword && typeof event.getModifierState === "function") setCapsLock(event.getModifierState("CapsLock"));
  };

  const input = (
    <input
      ref={inputRef}
      id={id}
      className={cx("bb-input", inputToneClass(tone), !Icon && wrapped && "fui:pl-3", inputClassName)}
      type={isPassword && revealed ? "text" : type}
      value={value}
      maxLength={maxLength}
      disabled={disabled}
      readOnly={readOnly}
      aria-invalid={shownError ? true : undefined}
      aria-describedby={fieldDescribedBy(id, { error: shownError, warning, success, hint }, [
        counting && ids.countId,
        ariaDescribedBy,
      ])}
      onChange={handleChange}
      onBlur={handleBlur}
      onKeyDown={(event) => {
        trackCaps(event);
        onKeyDown?.(event);
      }}
      onKeyUp={(event) => {
        trackCaps(event);
        onKeyUp?.(event);
      }}
      {...rest}
    />
  );

  return (
    <Field
      htmlFor={id}
      label={label}
      optional={optional}
      hint={hint}
      hintIcon={hintIcon}
      error={shownError}
      warning={warning}
      success={success}
      labelAction={labelAction}
      className={className}
      data-empty={value === "" || undefined}
      count={counting ? `${value.length} / ${maxLength}` : undefined}
      extra={
        isPassword && capsLock ? (
          <span className="bb-capslock" role="status">
            <TriangleAlert className="bb-ico" aria-hidden />
            Caps Lock is on
          </span>
        ) : null
      }
    >
      {wrapped ? (
        <div className={cx("bb-control", hasEndAction && "bb-control--end")}>
          {Icon ? <Icon className="bb-ico" aria-hidden /> : null}
          {input}
          {isPassword ? (
            <button
              type="button"
              className="bb-control__action"
              aria-label={revealed ? "Hide password" : "Show password"}
              aria-pressed={revealed}
              aria-controls={id}
              title={revealed ? "Hide password" : "Show password"}
              disabled={disabled}
              onClick={() => setRevealed((r) => !r)}
            >
              {revealed ? <EyeOff className="bb-ico" aria-hidden /> : <Eye className="bb-ico" aria-hidden />}
            </button>
          ) : showClear ? (
            <button
              type="button"
              className="bb-control__action"
              aria-label={clearLabel}
              title={clearLabel}
              onClick={() => {
                change("");
                inputRef.current?.focus();
              }}
            >
              <X className="bb-ico" aria-hidden />
            </button>
          ) : null}
        </div>
      ) : (
        input
      )}
    </Field>
  );
});
