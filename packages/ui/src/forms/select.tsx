"use client";

import {
  Children,
  forwardRef,
  isValidElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent as ReactFocusEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
} from "react";
import { createPortal } from "react-dom";
import type { LucideIcon } from "lucide-react";
import { Check } from "lucide-react";
import { cx } from "../lib/cx";
import { useGlide } from "../lib/glide";
import { useFieldId } from "../lib/use-id";
import { placePopover, type PopoverPlacement } from "../overlays/position";
import { useIsClient } from "../overlays/dom";
import { Field, fieldDescribedBy, fieldTone, type FieldBaseProps } from "./field";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

type NativeProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "className" | "multiple" | "size">;

export interface SelectControlProps extends NativeProps {
  /** Options to list. Or pass `<option>` children. */
  options?: SelectOption[];
  /** First option with an empty value, such as "Choose a budget head". */
  placeholder?: string;
  /** Leading Lucide icon for the current value. */
  icon?: LucideIcon;
  /** Class for the visible button. */
  selectClassName?: string;
  /** Class for the wrapper. */
  className?: string;
  /** Error or warning look on the button. */
  tone?: "error" | "warning";
  /** A search box at the top of the open list that filters the options. For long lists such as people. */
  searchable?: boolean;
  /** Placeholder for the search box. */
  searchPlaceholder?: string;
}

export interface SelectProps extends Omit<FieldBaseProps, "success">, Omit<SelectControlProps, "className" | "tone"> {}

/** "<option value='a'>Alpha</option>" children as options, so both ways of listing work. */
function textOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) => (typeof child === "string" || typeof child === "number" ? String(child) : isValidElement<{ children?: ReactNode }>(child) ? textOf(child.props.children) : ""))
    .join("");
}

function optionsFrom(children: ReactNode): SelectOption[] {
  const out: SelectOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    const el = child as ReactElement<{ value?: string | number; disabled?: boolean; children?: ReactNode }>;
    if (el.type === "option") {
      const label = textOf(el.props.children);
      out.push({ value: el.props.value !== undefined ? String(el.props.value) : label, label, disabled: el.props.disabled });
    } else if (el.props.children) {
      out.push(...optionsFrom(el.props.children));
    }
  });
  return out;
}

/** Tallest a searchable list gets, search box included. */
const SEARCH_MAX_HEIGHT = 360;

function setRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (typeof ref === "function") ref(value);
  else if (ref) (ref as { current: T | null }).current = value;
}

/**
 * The dropdown without its label: a button showing the choice and a listbox
 * that opens under it, the same in every browser and theme. The selected
 * fill and the hover fill slide between options (useGlide).
 *
 * A hidden native `<select>` keeps the value, so `name`, forms, `ref` and
 * `onChange(event)` with `event.target.value` work as before: choosing an
 * option sets it and fires a real change event.
 */
export const SelectControl = forwardRef<HTMLSelectElement, SelectControlProps>(function SelectControl(
  {
    options,
    placeholder,
    icon: Icon,
    selectClassName,
    className,
    tone,
    searchable,
    searchPlaceholder = "Search",
    children,
    id: givenId,
    value,
    defaultValue,
    onChange,
    onBlur,
    onFocus,
    disabled,
    name,
    required,
    form,
    autoFocus,
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    "aria-describedby": ariaDescribedBy,
    "aria-invalid": ariaInvalid,
    ...rest
  },
  ref,
) {
  const isClient = useIsClient();
  const autoId = useId();
  const id = givenId ?? `${autoId}-select`;
  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-opt-${i}`;

  const list: SelectOption[] = [
    ...(placeholder !== undefined ? [{ value: "", label: placeholder }] : []),
    ...(options ?? []),
    ...optionsFrom(children),
  ];
  const controlled = value !== undefined;
  const [inner, setInner] = useState(() =>
    defaultValue !== undefined ? String(defaultValue) : (list.find((o) => !o.disabled)?.value ?? ""),
  );
  const current = controlled ? String(value) : inner;
  const selectedIndex = list.findIndex((o) => o.value === current);
  const selected = list[selectedIndex];

  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [placement, setPlacement] = useState<PopoverPlacement | null>(null);
  const nativeRef = useRef<HTMLSelectElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  // Searchable: the open popover holds the search box and the list.
  const popRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const searchHeight = useRef<number | null>(null);
  const [anchorBottom, setAnchorBottom] = useState<number | null>(null);
  const typed = useRef({ text: "", timer: 0 });
  const inPopover = (node: Node) => !!(popRef.current?.contains(node) || listRef.current?.contains(node));
  useGlide(listRef, '[role="option"]', open && isClient);

  // The options shown: all, or those whose label holds the search text.
  const q = searchable ? query.trim().toLocaleLowerCase() : "";
  const isPlaceholderAt = (i: number) => placeholder !== undefined && i === 0;
  const shown = new Set(q ? [...list.keys()].filter((i) => !isPlaceholderAt(i) && list[i]!.label.toLocaleLowerCase().includes(q)) : list.keys());

  const enabledFrom = (start: number, step: 1 | -1): number => {
    for (let i = start; i >= 0 && i < list.length; i += step) if (!list[i]?.disabled && shown.has(i)) return i;
    return -1;
  };

  const show = () => {
    if (disabled) return;
    setPlacement(null);
    setQuery("");
    searchHeight.current = null;
    setActive(selectedIndex >= 0 ? selectedIndex : enabledFrom(0, 1));
    setOpen(true);
  };
  const hide = useCallback((focusTrigger: boolean) => {
    setOpen(false);
    if (focusTrigger) triggerRef.current?.focus();
  }, []);

  const choose = (index: number) => {
    const option = list[index];
    const native = nativeRef.current;
    if (!option || option.disabled || !native) return;
    hide(true);
    if (option.value === current) return;
    // Set the hidden select the way a person would, so React's onChange runs with a real event.
    const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
    setter?.call(native, option.value);
    native.dispatchEvent(new Event("change", { bubbles: true }));
  };

  // Place under the trigger (above when there is no room) and follow scrolling.
  useLayoutEffect(() => {
    if (!open || !isClient) return;
    const place = () => {
      const t = triggerRef.current?.getBoundingClientRect();
      const l = searchable ? popRef.current : listRef.current;
      if (!t || !l) return;
      // Searchable: size and side come from the full list when it opens, so typing never flips it;
      // above the trigger it is pinned by its bottom edge and shrinks towards the trigger.
      const height = searchable ? (searchHeight.current ??= Math.min(l.scrollHeight, SEARCH_MAX_HEIGHT)) : l.scrollHeight;
      const next = placePopover(t, { width: Math.max(l.offsetWidth, t.width), height }, { width: window.innerWidth, height: window.innerHeight });
      setPlacement(next);
      setAnchorBottom(searchable && next.side === "top" ? window.innerHeight - (t.top - 6) : null);
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, isClient, list.length, searchable]);

  // Focus the search box (or the list) once placed; keep the active option in view.
  const placed = !!placement;
  useEffect(() => {
    if (open && placed) (searchable ? searchRef.current : listRef.current)?.focus({ preventScroll: true });
  }, [open, placed, searchable]);
  useEffect(() => {
    if (open && active >= 0) document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" });
    // optionId only depends on id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, active]);

  // Close on a press outside the list and the button.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (inPopover(target) || triggerRef.current?.contains(target)) return;
      hide(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
    // inPopover only reads refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, hide]);

  const typeAhead = (key: string) => {
    window.clearTimeout(typed.current.timer);
    typed.current.text += key.toLocaleLowerCase();
    typed.current.timer = window.setTimeout(() => (typed.current.text = ""), 600);
    const start = open ? active : selectedIndex;
    const order = [...list.keys()].slice(start + 1).concat([...list.keys()].slice(0, start + 1));
    return order.find((i) => !list[i]?.disabled && list[i]!.label.toLocaleLowerCase().startsWith(typed.current.text)) ?? -1;
  };

  const onTriggerKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      show();
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const hit = typeAhead(event.key);
      if (hit >= 0) choose(hit);
    }
  };

  // Keys in the search box: arrows and Enter drive the list; everything else types.
  const onSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    const { key } = event;
    if (key === "Escape" || key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      hide(true);
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      const next = key === "ArrowDown" ? enabledFrom(active + 1, 1) : enabledFrom(active - 1, -1);
      if (next >= 0) setActive(next);
    } else if (key === "Enter") {
      event.preventDefault();
      if (shown.has(active)) choose(active);
    }
  };

  const onListKeyDown = (event: ReactKeyboardEvent<HTMLUListElement>) => {
    const { key } = event;
    // The list is portalled, but React bubbles its keys to a Sheet or Modal around the field.
    if (key === "Escape" || key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      hide(true);
    } else if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      const next = key === "ArrowDown" ? enabledFrom(active + 1, 1) : enabledFrom(active - 1, -1);
      if (next >= 0) setActive(next);
    } else if (key === "Home" || key === "End") {
      event.preventDefault();
      const next = key === "Home" ? enabledFrom(0, 1) : enabledFrom(list.length - 1, -1);
      if (next >= 0) setActive(next);
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      choose(active);
    } else if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const hit = typeAhead(key);
      if (hit >= 0) setActive(hit);
    }
  };

  const isPlaceholder = placeholder !== undefined && current === "";

  return (
    <div className={cx("bb-select", Icon && "bb-control", className)}>
      {Icon ? <Icon className="bb-ico" aria-hidden /> : null}
      <button
        ref={triggerRef}
        type="button"
        id={id}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        aria-required={required || undefined}
        disabled={disabled}
        autoFocus={autoFocus}
        className={cx(
          "bb-input bb-select__trigger",
          // Themes only dim disabled `.bb-input`; use the same token here.
          "disabled:opacity-(--opacity-disabled)",
          Icon && "fui:pl-[38px]",
          tone === "error" && "bb-input--error border-danger",
          tone === "warning" && "border-attention",
          isPlaceholder && "is-placeholder",
          selectClassName,
        )}
        onClick={() => (open ? hide(false) : show())}
        onKeyDown={onTriggerKeyDown}
        onFocus={onFocus as unknown as (event: ReactFocusEvent<HTMLButtonElement>) => void}
        onBlur={(event) => {
          // Moving into the list is not leaving the field.
          if (event.relatedTarget instanceof Node && inPopover(event.relatedTarget)) return;
          (onBlur as unknown as ((event: ReactFocusEvent<HTMLButtonElement>) => void) | undefined)?.(event);
        }}
      >
        <span className="bb-select__value">{selected?.label ?? placeholder ?? ""}</span>
      </button>
      <select
        ref={(node) => {
          nativeRef.current = node;
          setRef(ref, node);
        }}
        className="bb-select__native"
        tabIndex={-1}
        aria-hidden
        value={current}
        name={name}
        required={required}
        form={form}
        disabled={disabled}
        onChange={(event) => {
          if (!controlled) setInner(event.target.value);
          onChange?.(event);
        }}
        // Code that focuses the select (an error summary) lands on the button.
        onFocus={() => triggerRef.current?.focus()}
        {...rest}
      >
        {list.map((option, i) => (
          <option key={`${option.value}-${i}`} value={option.value} disabled={option.disabled}>
            {option.label}
          </option>
        ))}
      </select>
      {open && isClient
        ? createPortal(
            searchable ? (
              // Search box on top, the filtered list under it; focus stays in the box while arrows move the choice.
              <div
                ref={popRef}
                data-bb-overlay=""
                className="bb-menu bb-listbox bb-listbox--search fixed z-[70] flex flex-col overflow-hidden"
                style={{
                  ...(anchorBottom !== null ? { bottom: anchorBottom } : { top: placement?.top ?? 0 }),
                  left: placement?.left ?? 0,
                  minWidth: triggerRef.current?.offsetWidth,
                  maxHeight: placement ? Math.min(placement.maxHeight, SEARCH_MAX_HEIGHT) : undefined,
                  visibility: placement ? undefined : "hidden",
                }}
                onBlur={(event) => {
                  if (event.relatedTarget instanceof Node && (inPopover(event.relatedTarget) || event.relatedTarget === triggerRef.current)) return;
                  hide(false);
                }}
              >
                <input
                  ref={searchRef}
                  type="search"
                  className="bb-input bb-listbox__search mb-1 h-9 w-full shrink-0"
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  aria-controls={listId}
                  aria-activedescendant={active >= 0 && shown.has(active) ? optionId(active) : undefined}
                  aria-autocomplete="list"
                  autoComplete="off"
                  spellCheck={false}
                  value={query}
                  onChange={(event) => {
                    const next = event.target.value;
                    setQuery(next);
                    const nq = next.trim().toLocaleLowerCase();
                    const first = list.findIndex((o, i) => !o.disabled && (!nq || (!isPlaceholderAt(i) && o.label.toLocaleLowerCase().includes(nq))));
                    setActive(first);
                  }}
                  onKeyDown={onSearchKeyDown}
                />
                {shown.size === 0 ? (
                  <p className="bb-muted m-0 px-3 py-2 type-meta" role="status">
                    No matches
                  </p>
                ) : null}
                {renderList(true)}
              </div>
            ) : (
              renderList(false)
            ),
            document.body,
          )
        : null}
    </div>
  );

  function renderList(nested: boolean) {
    return (
      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        data-bb-overlay={nested ? undefined : ""}
        aria-labelledby={ariaLabelledBy ?? id}
        aria-activedescendant={!nested && active >= 0 ? optionId(active) : undefined}
        tabIndex={-1}
        className={nested ? "m-0 min-h-0 flex-1 list-none overflow-y-auto p-0 outline-none" : "bb-menu bb-listbox fixed z-[70] m-0 list-none overflow-y-auto outline-none"}
        style={
          nested
            ? undefined
            : {
                top: placement?.top ?? 0,
                left: placement?.left ?? 0,
                minWidth: triggerRef.current?.offsetWidth,
                maxHeight: placement ? Math.min(placement.maxHeight, 320) : undefined,
                visibility: placement ? undefined : "hidden",
              }
        }
        onKeyDown={nested ? undefined : onListKeyDown}
        onBlur={
          nested
            ? undefined
            : (event) => {
                if (event.relatedTarget instanceof Node && (listRef.current?.contains(event.relatedTarget) || event.relatedTarget === triggerRef.current)) return;
                hide(false);
              }
        }
      >
        {list.map((option, i) => !shown.has(i) ? null : (
          <li
            key={`${option.value}-${i}`}
            id={optionId(i)}
            role="option"
            aria-selected={i === selectedIndex}
            aria-disabled={option.disabled || undefined}
            data-glide-hover={i === active ? "" : undefined}
            className={cx("bb-menu__item bb-listbox__option", option.disabled && "is-disabled", option.value === "" && placeholder !== undefined && "is-placeholder")}
            onPointerDown={(event) => event.preventDefault()}
            onPointerEnter={() => !option.disabled && setActive(i)}
            onClick={() => choose(i)}
          >
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
            {i === selectedIndex ? <Check className="bb-ico bb-listbox__check" aria-hidden /> : null}
          </li>
        ))}
      </ul>
    );
  }
});

/**
 * One choice from a list, with its label, hint and error.
 * Fewer than six options: use Radio or SegmentedControl. Many more: a searchable Menu.
 * Spec: design/components/standard/Select.
 */
export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { label, optional, hint, hintIcon, error, warning, labelAction, className, id: givenId, "aria-describedby": ariaDescribedBy, ...rest },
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
      <SelectControl
        ref={ref}
        id={id}
        tone={tone === "error" ? "error" : tone === "warning" ? "warning" : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={fieldDescribedBy(id, { error, warning, hint }, [ariaDescribedBy])}
        {...rest}
      />
    </Field>
  );
});
