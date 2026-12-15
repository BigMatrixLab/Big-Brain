"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bold, Code, Hash, Italic, Link as LinkIcon, List, ListOrdered, Quote, type LucideIcon } from "lucide-react";
import { Tooltip, TextArea } from "@big-brain/ui";
import { applyMarkdown, type MarkdownAction } from "./markdown-format";

const TOOLS: { action: MarkdownAction; label: string; icon?: LucideIcon }[] = [
  { action: "heading", label: "Heading", icon: Hash },
  { action: "bold", label: "Bold", icon: Bold },
  { action: "italic", label: "Italic", icon: Italic },
  { action: "bullets", label: "Bulleted list", icon: List },
  { action: "numbers", label: "Numbered list", icon: ListOrdered },
  { action: "quote", label: "Quote", icon: Quote },
  { action: "link", label: "Link", icon: LinkIcon },
  { action: "code", label: "Inline code", icon: Code },
  { action: "codeblock", label: "Code block" },
];

export interface MarkdownFieldProps {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  limit?: number;
  error?: string;
  /** "Saved 10:42" and the like, shown by the text box. */
  saved?: ReactNode;
  rows?: number;
  maxRows?: number;
  /** Extra buttons at the end of the formatting row, such as the writing helper. */
  extraTools?: (controls: { setBusy: (busy: boolean) => void }) => ReactNode;
  /** Put the cursor in the box when it appears (used when a click on the rendered text opens it). */
  autoFocus?: boolean;
}

/**
 * A Markdown text box with a formatting row (and Ctrl or Cmd with B, I and K) The stored value is plain Markdown.
 * The saved text is shown rendered by the page around it, so there is no preview here.
 */
export function MarkdownField({ label, value, onValueChange, onBlur, placeholder, limit, error, saved, rows = 5, maxRows = 16, extraTools, autoFocus }: MarkdownFieldProps) {
  const area = useRef<HTMLTextAreaElement>(null);
  /** The text is being rewritten: a soft pulse over the box says so. */
  const [working, setWorking] = useState(false);
  useEffect(() => {
    const el = area.current;
    if (autoFocus && el) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
  }, [autoFocus]);

  const run = (action: MarkdownAction) => {
    const el = area.current;
    if (!el) return;
    const next = applyMarkdown(action, el.value, el.selectionStart, el.selectionEnd);
    onValueChange(next.value);
    // The text box re-renders with the new value first; then the selection can be restored.
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(next.selectionStart, next.selectionEnd);
    });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const action: MarkdownAction | null = event.key === "b" ? "bold" : event.key === "i" ? "italic" : event.key === "k" ? "link" : null;
    if (!action) return;
    event.preventDefault();
    run(action);
  };

  return (
    <div className="flex flex-col gap-1.5">
      <div className={working ? "[&_textarea]:animate-pulse [&_textarea]:bg-accent-soft" : undefined} aria-busy={working || undefined}>
      <TextArea
        ref={area}
        label={label}
        placeholder={placeholder}
        value={value}
        rows={rows}
        maxRows={maxRows}
        limit={limit}
        onValueChange={onValueChange}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        error={error}
        saved={saved}
        hint="Markdown works: # headings, **bold**, *italic*, - lists, [links](https://...) and ``` code blocks."
        readOnly={working}
      />
      </div>
      <div role="toolbar" aria-label="Markdown formatting" className="flex flex-wrap items-center gap-0.5">
        {TOOLS.map((tool) => (
          <Tooltip key={tool.action} content={tool.label} describe={false}>
            <button type="button" className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm" aria-label={tool.label} onMouseDown={(e) => e.preventDefault()} onClick={() => run(tool.action)}>
              {tool.icon ? <tool.icon className="bb-ico" aria-hidden /> : <span aria-hidden className="type-meta font-mono">{"{ }"}</span>}
            </button>
          </Tooltip>
        ))}
        {extraTools?.({ setBusy: setWorking })}
      </div>
    </div>
  );
}
