import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  type ChangeEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from "react";
import { Search, X } from "lucide-react";
import { Kbd } from "../actions/kbd";
import { cx } from "../lib/cx";
import { useControllableValue } from "./use-controllable";

export interface SearchFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "className" | "value" | "defaultValue" | "size" | "type"> {
  /** Accessible name of the input. Default "Search". */
  label?: string;
  value?: string;
  defaultValue?: string;
  /** Called with the new text on every change, and with "" when cleared. */
  onValueChange?: (value: string) => void;
  /** Called after typing pauses for `debounceMs`, and at once when cleared. */
  onSearch?: (query: string) => void;
  /** Pause before `onSearch`. Default 250ms. */
  debounceMs?: number;
  /** Shows a small spinner while results load. */
  busy?: boolean;
  /**
   * A single key that focuses the field from anywhere on the page, such as "/".
   * Shown as a keycap while the field is empty. Bind it on one field per page.
   */
  shortcut?: string;
  /** Class for the `bb-search` wrapper (width). */
  className?: string;
  /** Class for the `<input>` itself. */
  inputClassName?: string;
}

function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Search input with a magnifier, keycap shortcut and clear button. Escape clears it.
 * Spec: design/components/standard/SearchField.
 */
export const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField(
  {
    label = "Search",
    value: valueProp,
    defaultValue = "",
    onValueChange,
    onSearch,
    debounceMs = 250,
    busy,
    shortcut,
    className,
    inputClassName,
    onChange,
    onKeyDown,
    disabled,
    readOnly,
    ...rest
  },
  ref,
) {
  const inputRef = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inputRef.current as HTMLInputElement);
  const [value, setValue] = useControllableValue(valueProp, defaultValue);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const onSearchRef = useRef(onSearch);
  onSearchRef.current = onSearch;

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!shortcut || disabled) return;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== shortcut || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditable(event.target)) return;
      event.preventDefault();
      inputRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [shortcut, disabled]);

  const update = (next: string, immediate: boolean) => {
    setValue(next);
    onValueChange?.(next);
    clearTimeout(timer.current);
    if (!onSearchRef.current) return;
    if (immediate) onSearchRef.current(next);
    else timer.current = setTimeout(() => onSearchRef.current?.(next), debounceMs);
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    update(event.target.value, false);
    onChange?.(event);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape" && value !== "" && !readOnly) {
      // Clear first; a second Escape reaches whatever closes around it.
      event.preventDefault();
      event.stopPropagation();
      update("", true);
    }
    onKeyDown?.(event);
  };

  const editable = !disabled && !readOnly;

  return (
    <div className={cx("bb-search", className)} role="search">
      <Search className="bb-ico" aria-hidden />
      <input
        ref={inputRef}
        className={cx("bb-input", inputClassName)}
        type="text"
        enterKeyHint="search"
        autoComplete="off"
        aria-label={label}
        aria-keyshortcuts={shortcut}
        aria-busy={busy || undefined}
        value={value}
        disabled={disabled}
        readOnly={readOnly}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        {...rest}
      />
      {busy ? (
        <span className="bb-spin absolute top-3 right-11 text-text-muted" role="status">
          <span className="bb-sr">Searching</span>
        </span>
      ) : null}
      {value !== "" && editable ? (
        <button
          type="button"
          className="bb-control__action top-[3px]"
          aria-label="Clear search"
          title="Clear search"
          onClick={() => {
            update("", true);
            inputRef.current?.focus();
          }}
        >
          <X className="bb-ico" aria-hidden />
        </button>
      ) : shortcut ? (
        <Kbd aria-hidden>{shortcut}</Kbd>
      ) : null}
    </div>
  );
});
