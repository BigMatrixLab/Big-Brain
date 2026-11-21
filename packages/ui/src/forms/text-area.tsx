import {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ChangeEvent,
  type FocusEvent,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { CircleCheck } from "lucide-react";
import { cx } from "../lib/cx";
import { useFieldId } from "../lib/use-id";
import { Field, fieldDescribedBy, fieldIds, fieldTone, inputToneClass, type FieldBaseProps } from "./field";
import { useBlurValidation, useControllableValue } from "./use-controllable";

export interface TextAreaProps
  extends FieldBaseProps,
    Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className" | "value" | "defaultValue"> {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /**
   * Character limit. Shows "112 / 500" on the label row, turns indigo at 90%
   * and red past the limit with "Remove 12 characters to fit." People can type
   * past it so nothing they wrote is cut off; use `maxLength` for a hard stop.
   */
  limit?: number;
  /** Rows the field grows to before it scrolls. Default 10. */
  maxRows?: number;
  /** Draft status under the field, for example "Saved 10:41". */
  saved?: ReactNode;
  validate?: (value: string) => string | undefined;
  /** Class for the `<textarea>` itself. `className` goes on the field wrapper. */
  inputClassName?: string;
}

function overLimitMessage(over: number): string {
  return `Remove ${over} ${over === 1 ? "character" : "characters"} to fit.`;
}

/** Multi-line input that grows with its content. Spec: design/components/standard/TextArea. */
export const TextArea = forwardRef<HTMLTextAreaElement, TextAreaProps>(function TextArea(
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
    limit,
    maxRows = 10,
    saved,
    validate,
    "aria-describedby": ariaDescribedBy,
    ...rest
  },
  ref,
) {
  const id = useFieldId(givenId);
  const ids = fieldIds(id);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  useImperativeHandle(ref, () => areaRef.current as HTMLTextAreaElement);

  const [value, setValue] = useControllableValue(valueProp, defaultValue);
  const validation = useBlurValidation(validate);

  const length = value.length;
  const over = limit !== undefined ? length - limit : 0;
  const nearLimit = limit !== undefined && over <= 0 && length >= limit * 0.9;
  const shownError = error ?? (over > 0 ? overLimitMessage(over) : validation.message);
  const tone = fieldTone({ error: shownError, warning, success });

  const resize = useCallback(() => {
    const el = areaRef.current;
    if (!el) return;
    const style = window.getComputedStyle(el);
    const line = parseFloat(style.lineHeight) || 20;
    const chrome =
      parseFloat(style.paddingTop) +
      parseFloat(style.paddingBottom) +
      parseFloat(style.borderTopWidth) +
      parseFloat(style.borderBottomWidth);
    const max = line * maxRows + chrome;
    el.style.height = "auto";
    const needed = el.scrollHeight + parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    el.style.height = `${Math.min(needed, max)}px`;
    el.style.overflowY = needed > max ? "auto" : "hidden";
  }, [maxRows]);

  useLayoutEffect(resize, [resize, value]);

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const next = event.target.value;
    setValue(next);
    onValueChange?.(next);
    validation.onChangeCheck(next);
    onChange?.(event);
  };

  const handleBlur = (event: FocusEvent<HTMLTextAreaElement>) => {
    validation.onBlurCheck(event.target.value);
    onBlur?.(event);
  };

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
      data-empty={length === 0 || undefined}
      count={limit !== undefined ? `${length} / ${limit}` : undefined}
      countTone={over > 0 ? "error" : nearLimit ? "warning" : "default"}
      footer={
        saved ? (
          <span className="bb-saved" role="status">
            <CircleCheck className="bb-ico" aria-hidden />
            {saved}
          </span>
        ) : null
      }
    >
      <textarea
        ref={areaRef}
        id={id}
        className={cx("bb-textarea disabled:opacity-(--opacity-disabled)", inputToneClass(tone), inputClassName)}
        value={value}
        aria-invalid={shownError ? true : undefined}
        aria-describedby={fieldDescribedBy(id, { error: shownError, warning, success, hint }, [
          limit !== undefined && ids.countId,
          ariaDescribedBy,
        ])}
        onChange={handleChange}
        onBlur={handleBlur}
        {...rest}
      />
    </Field>
  );
});
