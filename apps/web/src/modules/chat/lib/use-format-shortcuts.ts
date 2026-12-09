"use client";

import { useMemo, type ClipboardEvent, type KeyboardEvent } from "react";
import { applyFormat, pasteAsLink, shouldPasteAsLink, type FormatAction, type FormatResult } from "./format-text";

/** Maps a key press (Ctrl or Cmd held) to a format action, or null. */
export function formatActionForKey(event: {
  key: string;
  code: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
}): FormatAction | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (!event.shiftKey) {
    if (event.code === "KeyB" || key === "b") return "bold";
    if (event.code === "KeyI" || key === "i") return "italic";
    if (event.code === "KeyU" || key === "u") return "underline";
    if (event.code === "KeyE" || key === "e") return "code";
    if (event.code === "KeyK" || key === "k") return "link";
    return null;
  }
  if (event.code === "KeyX" || key === "x") return "strike";
  if (event.code === "Period" || key === ">" || key === ".") return "quote";
  if (event.code === "Digit8" || key === "*" || key === "8") return "list";
  return null;
}

export interface FormatHandlers {
  /** Handles the shortcuts. Calls preventDefault when it acted, so check `defaultPrevented` before Enter-to-send. */
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  /** Turns a pasted URL over selected text into [text](url). Leaves every other paste alone. */
  onPaste: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
}

/**
 * Format shortcuts for a plain textarea.
 * `apply` receives the new value and selection; set your state from it and restore the
 * selection after render (setSelectionRange in a layout effect).
 * IME composition and the Enter key are never touched.
 */
export function useFormatShortcuts(apply: (result: FormatResult) => void): FormatHandlers {
  return useMemo(() => createFormatHandlers(apply), [apply]);
}

/** Same as the hook, for code that is not a component. */
export function createFormatHandlers(apply: (result: FormatResult) => void): FormatHandlers {
  return {
    onKeyDown(event) {
      if (event.nativeEvent.isComposing || event.defaultPrevented) return;
      const action = formatActionForKey(event);
      if (!action) return;
      event.preventDefault();
      const el = event.currentTarget;
      apply(applyFormat(action, el.value, el.selectionStart, el.selectionEnd));
    },
    onPaste(event) {
      if (event.defaultPrevented) return;
      const el = event.currentTarget;
      const text = event.clipboardData.getData("text/plain");
      if (!shouldPasteAsLink(text, { start: el.selectionStart, end: el.selectionEnd })) return;
      event.preventDefault();
      apply(pasteAsLink(el.value, el.selectionStart, el.selectionEnd, text));
    },
  };
}
