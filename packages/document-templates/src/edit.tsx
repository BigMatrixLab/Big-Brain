import { createContext, Fragment, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { formatTaka, parseTaka } from "@big-brain/shared";
import {
  DOCUMENT_OPTION_PREFIX,
  DOCUMENT_TEXT_PREFIX,
  type DocumentFieldDef,
  type DocumentFieldValue,
  type DocumentFields,
} from "@big-brain/types";
import { formatDocDate, formatMonth } from "./format";
import type { DocumentRenderData, Letterhead } from "./letterhead-types";

/**
 * Edit mode. The issue form shows the document itself: every piece of template text can be
 * reworded (stored as `t:<key>` in the fields) and every field is changed where it appears.
 * Without an editor the same components print plain text, so the preview, the PDF and the
 * edit form are one layout.
 */
export interface DocumentEditor {
  /** The type's fields, for labels, placeholders and which ones are required. */
  fieldDefs: DocumentFieldDef[];
  /** Sets a field; undefined clears it. */
  setField: (id: string, value: DocumentFieldValue | undefined) => void;
  /** Field problems to show on the page, by field id. */
  errors?: Record<string, string>;
}

interface DocContext {
  data: DocumentRenderData;
  letterhead: Letterhead;
  editor: DocumentEditor | null;
}

const Ctx = createContext<DocContext | null>(null);

export function DocProvider({ value, children }: { value: DocContext; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDoc(): DocContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("Document components render inside DocumentPage");
  return ctx;
}

/** True while the page is the edit form. */
export function useEditing(): boolean {
  return useDoc().editor !== null;
}

/** A page option such as `nsuSeal` or `vat`: on unless set to 0. */
export function optionOn(fields: DocumentFields, option: string): boolean {
  return fields[`${DOCUMENT_OPTION_PREFIX}${option}`] !== 0;
}

/** The issuer's wording for a piece of template text, or the template's own. */
export function textFor(fields: DocumentFields, key: string, fallback: string): string {
  const own = fields[`${DOCUMENT_TEXT_PREFIX}${key}`];
  return typeof own === "string" ? own : fallback;
}

const clean = (s: string) => s.replace(/ /g, " ");

interface EditableProps {
  value: string;
  label: string;
  placeholder?: string;
  multiline?: boolean;
  block?: boolean;
  invalid?: string;
  field?: boolean;
  className?: string;
  /** While typing. */
  onChange?: (text: string) => void;
  /** On leaving the text. */
  onCommit?: (text: string) => void;
  /** Text to show while focused, when it differs from the shown value (raw money). */
  editValue?: string;
}

/** Plain-text contentEditable that keeps the caret: the DOM is only rewritten while it is not focused. */
function Editable({ value, label, placeholder, multiline, block, invalid, field, className, onChange, onCommit, editValue }: EditableProps) {
  const ref = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.ownerDocument.activeElement !== el && el.textContent !== value) el.textContent = value;
  }, [value]);
  const Tag = block ? "div" : "span";
  return (
    <Tag
      ref={(el: HTMLElement | null) => {
        ref.current = el;
      }}
      className={["bbdoc-ed", field ? "bbdoc-ed--field" : "", block ? "bbdoc-ed--block" : "", className ?? ""].filter(Boolean).join(" ")}
      contentEditable="plaintext-only"
      suppressContentEditableWarning
      role="textbox"
      tabIndex={0}
      aria-label={label}
      aria-multiline={multiline || undefined}
      aria-invalid={invalid ? true : undefined}
      title={invalid}
      spellCheck
      data-placeholder={placeholder}
      onFocus={(e) => {
        if (editValue !== undefined && e.currentTarget.textContent !== editValue) {
          e.currentTarget.textContent = editValue;
          const range = document.createRange();
          range.selectNodeContents(e.currentTarget);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(range);
        }
      }}
      onInput={(e) => onChange?.(clean(e.currentTarget.innerText))}
      onBlur={(e) => {
        const text = clean(e.currentTarget.innerText);
        onCommit?.(text);
        // Show the formatted value again, or the last good one if the text did not parse.
        if (editValue !== undefined) e.currentTarget.textContent = value;
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" || (!multiline && e.key === "Enter")) {
          e.preventDefault();
          // Escape leaves the text, not the sheet around the page.
          e.stopPropagation();
          e.currentTarget.blur();
        }
      }}
    />
  );
}

export interface TxtProps {
  /** Key for the issuer's wording: stored as `t:<k>`. */
  k: string;
  /** The template's wording. */
  d: string;
  block?: boolean;
  multiline?: boolean;
  /** Accessible name while editing. Defaults to the template text. */
  label?: string;
}

/** A piece of template text. Prints the issuer's wording when they changed it. */
export function Txt({ k, d, block, multiline, label }: TxtProps) {
  const { data, editor } = useDoc();
  const value = textFor(data.fields, k, d);
  if (!editor) return <>{value}</>;
  const set = (text: string) => editor.setField(`${DOCUMENT_TEXT_PREFIX}${k}`, text === d ? undefined : text);
  return (
    <Editable
      value={value}
      label={label ?? `Text: ${d.trim().slice(0, 60) || "empty"}`}
      placeholder="Add text"
      block={block}
      multiline={multiline}
      onChange={set}
    />
  );
}

/** Wording with fields in it: tx("intro")`We offer you ${position} from ${start}.` Each run of words is editable. */
export function tx(key: string) {
  return (strings: TemplateStringsArray, ...values: ReactNode[]): ReactNode => (
    <>
      {strings.map((s, i) => (
        <Fragment key={i}>
          {s ? <Txt k={`${key}.${i}`} d={s} /> : null}
          {i < values.length ? values[i] : null}
        </Fragment>
      ))}
    </>
  );
}

export type FieldKind = "text" | "longtext" | "date" | "month" | "money" | "number";

/** A field shown as text: dates formally, money in taka, empty as "". */
export function formatField(value: DocumentFieldValue | undefined, kind: FieldKind): string {
  if (value === undefined || value === "") return "";
  switch (kind) {
    case "date":
      return typeof value === "string" ? formatDocDate(value) : "";
    case "month":
      return typeof value === "string" ? formatMonth(value) : "";
    case "money":
      return typeof value === "number" && Number.isSafeInteger(value) ? formatTaka(value) : "";
    case "number":
      return typeof value === "number" ? value.toLocaleString("en-IN") : String(value);
    default:
      return String(value).trim();
  }
}

export interface FldProps {
  id: string;
  kind?: FieldKind;
  /** Shown while editing an empty field; defaults to the field's label. */
  placeholder?: string;
  block?: boolean;
  /** Prints this instead of the formatted value (for example in words). */
  className?: string;
}

/** A field where it appears on the page. Editing it changes every place that shows it. */
export function Fld({ id, kind = "text", placeholder, block, className }: FldProps) {
  const { data, editor } = useDoc();
  const value = data.fields[id];
  const shown = formatField(value, kind);
  if (!editor) {
    if (!shown) return null;
    return className ? <span className={className}>{shown}</span> : <>{shown}</>;
  }
  const def = editor.fieldDefs.find((d) => d.id === id);
  const label = def?.label ?? id;
  const invalid = editor.errors?.[id];
  const ph = placeholder ?? label;
  if (kind === "date" || kind === "month") {
    return <PickField id={id} kind={kind} value={typeof value === "string" ? value : ""} shown={shown} label={label} placeholder={ph} invalid={invalid} />;
  }
  if (kind === "money" || kind === "number") {
    const raw = typeof value === "number" ? (kind === "money" ? formatTaka(value, { symbol: false }).replace(/\.00$/, "") : String(value)) : "";
    return (
      <Editable
        value={shown}
        editValue={raw}
        label={label}
        placeholder={kind === "money" ? `${ph}, in taka` : ph}
        invalid={invalid}
        field
        className={className}
        onCommit={(text) => {
          const t = text.trim();
          if (!t) return editor.setField(id, undefined);
          if (kind === "money") {
            const poisha = parseTaka(t);
            if (poisha !== null && poisha >= 0) editor.setField(id, poisha);
          } else {
            const n = Number(t.replace(/,/g, ""));
            if (Number.isFinite(n) && n >= 0) editor.setField(id, Math.round(n * 100) / 100);
          }
        }}
      />
    );
  }
  return (
    <Editable
      value={typeof value === "string" ? value : shown}
      label={label}
      placeholder={ph}
      invalid={invalid}
      field
      block={block}
      multiline={kind === "longtext"}
      className={className}
      onChange={(text) => editor.setField(id, text.trim() ? text : undefined)}
    />
  );
}

/** Dates and months: the formatted value, with the browser's picker over it. */
function PickField({
  id,
  kind,
  value,
  shown,
  label,
  placeholder,
  invalid,
}: {
  id: string;
  kind: "date" | "month";
  value: string;
  shown: string;
  label: string;
  placeholder: string;
  invalid?: string;
}) {
  const { editor } = useDoc();
  const [focused, setFocused] = useState(false);
  return (
    <span className="bbdoc-ed bbdoc-ed--field bbdoc-ed-pick" aria-invalid={invalid ? true : undefined} title={invalid} data-focused={focused || undefined}>
      {shown || <span className="bbdoc-ed-ph">{placeholder}</span>}
      <input
        type={kind}
        value={value}
        aria-label={label}
        aria-invalid={invalid ? true : undefined}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker?.();
          } catch {
            // Some browsers only open the picker from their own button. Typing still works.
          }
        }}
        onChange={(e) => editor?.setField(id, e.currentTarget.value || undefined)}
      />
    </span>
  );
}

/** Choice field as tick boxes on the page (payment mode). One can be chosen. */
export function ChoiceBoxes({ id, options }: { id: string; options: string[] }) {
  const { data, editor } = useDoc();
  const chosen = data.fields[id];
  const invalid = editor?.errors?.[id];
  if (!editor) {
    return (
      <>
        {options.map((o) => (
          <span key={o} className={`bbdoc-opt${o === chosen ? " bbdoc-on" : ""}`}>
            <span className="bbdoc-box" aria-hidden />
            {o}
            {o === chosen ? <span className="bbdoc-sr"> (selected)</span> : null}
          </span>
        ))}
      </>
    );
  }
  const label = editor.fieldDefs.find((d) => d.id === id)?.label ?? id;
  return (
    <span role="radiogroup" aria-label={label} aria-invalid={invalid ? true : undefined} title={invalid} className={invalid ? "bbdoc-ed" : undefined}>
      {options.map((o, i) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={o === chosen}
          className={`bbdoc-opt${o === chosen ? " bbdoc-on" : ""}`}
          style={i ? { marginLeft: "6mm" } : undefined}
          onClick={() => editor.setField(id, o)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
            e.preventDefault();
            const next = options[(i + (e.key === "ArrowRight" ? 1 : options.length - 1)) % options.length];
            if (next) editor.setField(id, next);
            const sibling = e.key === "ArrowRight" ? e.currentTarget.nextElementSibling : e.currentTarget.previousElementSibling;
            (sibling as HTMLElement | null)?.focus();
          }}
        >
          <span className="bbdoc-box" aria-hidden />
          {o}
        </button>
      ))}
    </span>
  );
}

/** Whether a field has a value, for rows and paragraphs that only print when filled in. */
export function hasValue(fields: DocumentFields, id: string): boolean {
  const v = fields[id];
  return v !== undefined && v !== "";
}

export { Editable as EditableText };
