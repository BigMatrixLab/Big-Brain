"use client";

import type { RefObject } from "react";
import { Bold, Code, Italic, Link as LinkIcon, List, Quote, Strikethrough, type LucideIcon } from "lucide-react";
import { Tooltip, type ComposerHandle } from "@big-brain/ui";
import { AiImproveButton } from "@/shared/ai/ai-improve-button";
import { applyFormat, type FormatAction } from "../lib/format-text";

interface Tool {
  action: FormatAction;
  label: string;
  icon: LucideIcon;
  keys: string[];
  /** For aria-keyshortcuts. */
  aria: string;
}

const TOOLS: Tool[] = [
  { action: "bold", label: "Bold text", icon: Bold, keys: ["Mod", "B"], aria: "Control+B Meta+B" },
  { action: "italic", label: "Italic text", icon: Italic, keys: ["Mod", "I"], aria: "Control+I Meta+I" },
  { action: "strike", label: "Strike text", icon: Strikethrough, keys: ["Mod", "Shift", "X"], aria: "Control+Shift+X Meta+Shift+X" },
  { action: "code", label: "Format as code", icon: Code, keys: ["Mod", "E"], aria: "Control+E Meta+E" },
  { action: "link", label: "Add link", icon: LinkIcon, keys: ["Mod", "K"], aria: "Control+K Meta+K" },
  { action: "quote", label: "Quote lines", icon: Quote, keys: ["Mod", "Shift", "."], aria: "Control+Shift+. Meta+Shift+." },
  { action: "list", label: "Make bulleted list", icon: List, keys: ["Mod", "Shift", "8"], aria: "Control+Shift+8 Meta+Shift+8" },
];

export interface FormatToolbarProps {
  composer: RefObject<ComposerHandle | null>;
  disabled?: boolean;
  /** A /secret message is being written: it stays off the outside AI service. */
  noAi?: boolean;
  className?: string;
}

/** Slim formatting row under the message box. Buttons never take focus from the text, so the selection stays. */
export function FormatToolbar({ composer, disabled, noAi, className }: FormatToolbarProps) {
  const run = (action: FormatAction) => {
    const handle = composer.current;
    const current = handle?.getSelection();
    if (!handle || !current) return;
    handle.applyEdit(applyFormat(action, current.value, current.start, current.end));
  };

  return (
    <div className={className} role="toolbar" aria-label="Text formatting">
      <div className="flex flex-wrap items-center gap-0.5 px-1 pt-1">
        {TOOLS.map((tool) => (
          <Tooltip key={tool.action} content={tool.label} shortcut={tool.keys} describe={false}>
            <button
              type="button"
              className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm"
              aria-label={tool.label}
              aria-keyshortcuts={tool.aria}
              disabled={disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run(tool.action)}
            >
              <tool.icon className="bb-ico" aria-hidden />
            </button>
          </Tooltip>
        ))}
        {!noAi && (
          <AiImproveButton
            disabled={disabled}
            getText={() => composer.current?.getSelection()?.value ?? ""}
            apply={(text) => composer.current?.applyEdit({ value: text, selectionStart: text.length, selectionEnd: text.length })}
          />
        )}
      </div>
    </div>
  );
}
