"use client";

import { useRef, useState } from "react";
import { Button } from "@big-brain/ui";
import type { ChatEditorHandle } from "@/shared/rich-editor/chat-editor";
import { ChatFormatBar } from "@/shared/rich-editor/chat-format-bar";
import { useComposerPreference } from "../lib/composer-preference";
import { useIsDesktop } from "../lib/use-is-desktop";
import { ChatInput, type ChatInputHandle } from "./chat-input";
import { PlainMessageEditor, type MessageEditorProps } from "./plain-message-editor";

/** Edits a message in place: the live editor, or the plain box when Settings asks for it. */
export function MessageEditor(props: MessageEditorProps) {
  return useComposerPreference() === "plain" ? <PlainMessageEditor {...props} /> : <RichMessageEditor {...props} />;
}

/** Enter saves, Shift+Enter adds a line, Escape cancels. The text is in the saved chat format. */
function RichMessageEditor({ initial, onSave, onCancel, className }: MessageEditorProps) {
  const input = useRef<ChatInputHandle>(null);
  const isDesktop = useIsDesktop();
  const [editor, setEditor] = useState<ChatEditorHandle | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (busy) return;
    const text = input.current?.getText() ?? "";
    if (!text.trim()) {
      setError("Write something, or cancel and delete the message instead.");
      return;
    }
    setBusy(true);
    const ok = await onSave(text);
    setBusy(false);
    if (!ok) setError("Could not save your change. Check your connection and try again.");
  };

  // The editor keeps the closures it was given, so they call through refs to see the latest state.
  const saveRef = useRef(save);
  saveRef.current = save;

  return (
    <div className={className ?? "flex max-w-[640px] flex-col gap-2 py-2 pr-3 pl-16"}>
      <span className="bb-label" aria-hidden>
        Edit message
      </span>
      <div className="bb-composer bb-cut group w-full">
        {isDesktop && editor && (
          <div className="bb-composer__format hidden group-focus-within:flex">
            <ChatFormatBar handle={editor} version={version} />
          </div>
        )}
        <ChatInput
          ref={input}
          label="Edit message"
          initialText={initial}
          maxRows={8}
          autoFocus
          onChange={() => {
            setVersion((v) => v + 1);
            setError((current) => (current ? null : current));
          }}
          onSubmit={() => void saveRef.current()}
          onCancel={onCancel}
          onSelectionChange={() => setVersion((v) => v + 1)}
          onEditorChange={(handle) => {
            setEditor(handle);
            handle?.focus();
          }}
        />
      </div>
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
        <span className="bb-muted text-[12px]">Enter to save, Escape to cancel. Shift+Enter for a new line</span>
      </div>
    </div>
  );
}
