"use client";

import { useRef, useState, type ReactNode } from "react";
import { Bold, Code, Hash, Italic, Link as LinkIcon, List, ListOrdered, Quote, type LucideIcon } from "lucide-react";
import { Tooltip, TextArea } from "@big-brain/ui";
import { LazyMarkdownView } from "./markdown-view.lazy";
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
}

/**
 * A Markdown text box: Write (with a formatting row and the same shortcuts: Ctrl or Cmd with B, I and K) and Preview,
 * which shows the text as it will read once saved. The stored value is plain Markdown.
 */
export function MarkdownField({ label, value, onValueChange, onBlur, placeholder, limit, error, saved, rows = 5, maxRows = 16 }: MarkdownFieldProps) {
  const [mode, setMode] = useState<"write" | "preview">("write");
  const area = useRef<HTMLTextAreaElement>(null);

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

  const switcher = (
    <div role="group" aria-label={`${label} view`} className="flex gap-1">
      {(["write", "preview"] as const).map((m) => (
        <button key={m} type="button" className={`bb-btn bb-btn--sm ${mode === m ? "bb-btn--secondary" : "bb-btn--ghost"}`} aria-pressed={mode === m} onClick={() => setMode(m)}>
          {m === "write" ? "Write" : "Preview"}
        </button>
      ))}
    </div>
  );

  if (mode === "preview") {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="bb-label">{label}</span>
          {switcher}
        </div>
        <div className="min-h-24 rounded-control border border-separator p-3" aria-live="polite">
          {value.trim() ? <LazyMarkdownView source={value} /> : <p className="bb-muted m-0 text-[14px]">Nothing to preview yet.</p>}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <TextArea
        ref={area}
        label={label}
        labelAction={switcher}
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
      />
      <div role="toolbar" aria-label="Markdown formatting" className="flex flex-wrap items-center gap-0.5">
        {TOOLS.map((tool) => (
          <Tooltip key={tool.action} content={tool.label} describe={false}>
            <button type="button" className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm" aria-label={tool.label} onMouseDown={(e) => e.preventDefault()} onClick={() => run(tool.action)}>
              {tool.icon ? <tool.icon className="bb-ico" aria-hidden /> : <span aria-hidden className="type-meta font-mono">{"{ }"}</span>}
            </button>
          </Tooltip>
        ))}
      </div>
    </div>
  );
}
