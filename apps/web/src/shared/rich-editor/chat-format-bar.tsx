"use client";

import { Bold, Code, Italic, Link as LinkIcon, List, ListOrdered, Quote, ScrollText, Strikethrough, Underline, type LucideIcon } from "lucide-react";
import { useEffect, useRef, type KeyboardEvent } from "react";
import { IconButton, Kbd } from "@big-brain/ui";
import type { ChatEditorHandle, ChatFormat } from "./chat-editor-types";

interface Tool {
  cmd: ChatFormat;
  label: string;
  icon: LucideIcon;
  keys: string[];
}

/** Groups are separated by a thin line. "Mod" is Control or Command. */
const GROUPS: Tool[][] = [
  [
    { cmd: "bold", label: "Bold", icon: Bold, keys: ["Mod", "B"] },
    { cmd: "italic", label: "Italic", icon: Italic, keys: ["Mod", "I"] },
    { cmd: "underline", label: "Underline", icon: Underline, keys: ["Mod", "U"] },
    { cmd: "strike", label: "Strikethrough", icon: Strikethrough, keys: ["Mod", "Shift", "X"] },
  ],
  [
    { cmd: "code", label: "Inline code", icon: Code, keys: ["Mod", "E"] },
    { cmd: "codeBlock", label: "Code block", icon: ScrollText, keys: ["Mod", "Alt", "C"] },
    { cmd: "quote", label: "Quote", icon: Quote, keys: ["Mod", "Shift", "B"] },
  ],
  [
    { cmd: "bulletList", label: "Bulleted list", icon: List, keys: ["Mod", "Shift", "8"] },
    { cmd: "orderedList", label: "Numbered list", icon: ListOrdered, keys: ["Mod", "Shift", "7"] },
  ],
  [{ cmd: "link", label: "Link", icon: LinkIcon, keys: ["Mod", "K"] }],
];

const NONE: ReadonlySet<ChatFormat> = new Set();

function ariaShortcuts(keys: string[]): string {
  const join = (mod: string) => keys.map((k) => (k === "Mod" ? mod : k)).join("+");
  return `${join("Control")} ${join("Meta")}`;
}

/** Buttons keep the editor's focus and selection: the mouse down is cancelled. */
const keepFocus = { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() };

export interface ChatFormatBarProps {
  handle: ChatEditorHandle | null;
  /** Changes whenever the selection or content changes, so the pressed states update. */
  version: number;
  disabled?: boolean;
}

/** Formatting buttons for the chat editor. One tab stop; arrow keys move between buttons. 44px targets on touch screens. */
export function ChatFormatBar({ handle, version, disabled = false }: ChatFormatBarProps) {
  const root = useRef<HTMLDivElement>(null);
  const off = disabled || !handle;
  // `version` is the signal to read the active formats again.
  const active = version >= 0 && handle ? handle.activeFormats() : NONE;

  // One tab stop for the whole bar (roving tabindex), set on the DOM so every button takes part.
  useEffect(() => {
    const buttons = Array.from(root.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const current = buttons.find((b) => b.dataset.roving === "on" && !b.disabled) ?? buttons.find((b) => !b.disabled);
    buttons.forEach((b) => {
      b.tabIndex = b === current ? 0 : -1;
      b.dataset.roving = b === current ? "on" : "off";
    });
  });

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const buttons = Array.from(root.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    const step = event.key === "ArrowRight" ? 1 : -1;
    const next = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + step + buttons.length) % buttons.length;
    root.current?.querySelectorAll("button").forEach((b) => {
      b.dataset.roving = "off";
      b.tabIndex = -1;
    });
    const target = buttons[next] as HTMLButtonElement;
    target.dataset.roving = "on";
    target.tabIndex = 0;
    target.focus();
  };

  return (
    <div ref={root} className="bb-chatfmt" role="toolbar" aria-label="Formatting" aria-orientation="horizontal" onKeyDown={onKeyDown}>
      {GROUPS.map((group, g) => (
        <span key={g} className="bb-chatfmt__group" role="group">
          {g > 0 ? <span className="bb-chatfmt__sep" role="separator" aria-orientation="vertical" /> : null}
          {group.map((tool) => (
            <IconButton
              key={tool.cmd}
              label={tool.label}
              icon={tool.icon}
              size="sm"
              pressed={active.has(tool.cmd)}
              disabled={off}
              tooltip={
                <>
                  {tool.label} {tool.keys.map((k) => <Kbd key={k}>{k}</Kbd>)}
                </>
              }
              aria-keyshortcuts={ariaShortcuts(tool.keys)}
              onClick={() => handle?.format(tool.cmd)}
              {...keepFocus}
            />
          ))}
        </span>
      ))}
    </div>
  );
}
