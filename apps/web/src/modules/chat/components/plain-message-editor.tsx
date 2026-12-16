"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "@big-brain/ui";
import { useFormatShortcuts } from "../lib/use-format-shortcuts";
import type { FormatResult } from "../lib/format-text";

export interface MessageEditorProps {
  initial: string;
  onSave: (text: string) => Promise<boolean>;
  onCancel: () => void;
  /** Replaces the chat-log padding, for use outside the message list. */
  className?: string;
}

/** The plain box for editing a message in place (Settings: "Use the plain message box"). Enter saves, Shift+Enter adds a line, Escape cancels. */
export function PlainMessageEditor({ initial, onSave, onCancel, className }: MessageEditorProps) {
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const nextSelection = useRef<{ start: number; end: number } | null>(null);
  const applyFormat = useCallback((result: FormatResult) => {
    nextSelection.current = { start: result.selectionStart, end: result.selectionEnd };
    setValue(result.value);
    setError(null);
  }, []);
  const format = useFormatShortcuts(applyFormat);

  // After a shortcut rewrites the text, put the selection where the shortcut says.
  useLayoutEffect(() => {
    const el = ref.current;
    const wanted = nextSelection.current;
    if (!el || !wanted) return;
    nextSelection.current = null;
    el.setSelectionRange(wanted.start, wanted.end);
  }, [value]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [value]);

  const save = async () => {
    if (busy) return;
    if (!value.trim()) {
      setError("Write something, or cancel and delete the message instead.");
      return;
    }
    setBusy(true);
    const ok = await onSave(value);
    setBusy(false);
    if (!ok) setError("Could not save your change. Check your connection and try again.");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    format.onKeyDown(event);
    if (event.defaultPrevented) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void save();
    }
  };

  return (
    <div className={className ?? "flex max-w-[640px] flex-col gap-2 py-2 pr-3 pl-16"}>
      <label className="bb-label" htmlFor={fieldId}>
        Edit message
      </label>
      <textarea
        id={fieldId}
        ref={ref}
        className="bb-textarea w-full resize-none"
        rows={2}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${fieldId}-hint`}
        onChange={(e) => {
          setValue(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={onKeyDown}
        onPaste={format.onPaste}
      />
      {error && (
        <p className="bb-field__error m-0" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" busy={busy} busyLabel="Saving" onClick={() => void save()}>
          Save changes
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <span id={`${fieldId}-hint`} className="bb-muted text-[12px]">
          Enter to save, Escape to cancel. Ctrl+B bold, Ctrl+I italic, Ctrl+K link
        </span>
      </div>
    </div>
  );
}
