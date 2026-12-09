"use client";

import { forwardRef, useCallback, useId, useImperativeHandle, useRef, useState, type DragEvent } from "react";
import { CircleAlert, SendHorizontal } from "lucide-react";
import { Tooltip, cx, type ComposerAttachment } from "@big-brain/ui";
import type { ChatEditorHandle, ChatSuggestionKey } from "@/shared/rich-editor/chat-editor";
import { ChatFormatBar } from "@/shared/rich-editor/chat-format-bar";
import { canSend, readyAttachmentIds, runSend } from "../lib/composer-logic";
import { useIsDesktop } from "../lib/use-is-desktop";
import { ChatInput, type ChatInputHandle } from "./chat-input";
import { AttachmentChips, ComposerButtons } from "./rich-composer-parts";

/** What the mention, emoji, clips and sound pickers use. Same four calls as the old ComposerHandle. */
export interface RichComposerHandle {
  focus(): void;
  insertText(text: string): void;
  completeMention(handle: string): void;
  completeEmoji(emoji: string): void;
}

export interface RichComposerProps {
  /** Names the box: "Message #lab-general". Also the placeholder unless one is given. */
  label: string;
  placeholder?: string;
  /** Text to start with (a restored draft). The box is rebuilt when the owner changes its `key`. */
  initialText?: string;
  /** Called with the saved-format text on every change. */
  onTextChange?: (text: string) => void;
  /** Return a promise to show Sending; the text clears when it resolves and stays, with the error, when it rejects. */
  onSend: (text: string, attachmentIds: string[]) => void | Promise<void>;
  attachments?: ComposerAttachment[];
  onAttachFiles?: (files: File[]) => void;
  onRemoveAttachment?: (id: string) => void;
  accept?: string;
  onMentionQuery?: (query: string | null) => void;
  onEmojiQuery?: (query: string | null) => void;
  suggestionsOpen?: boolean;
  onSuggestionKey?: (key: ChatSuggestionKey) => void;
  onEmoji?: () => void;
  onClips?: () => void;
  onSound?: () => void;
  /** Up arrow in an empty box. */
  onEditLast?: () => void;
  disabled?: boolean;
  /** "Only admins can post in #announcements". Replaces the placeholder. */
  disabledReason?: string;
  sending?: boolean;
  error?: string | null;
  /** "Draft restored". Shown in the bar. */
  draftHint?: string;
  maxRows?: number;
  className?: string;
}

/** The message box with the live editor: same chrome, buttons and send rules as the plain Composer. */
export const RichComposer = forwardRef<RichComposerHandle, RichComposerProps>(function RichComposer(
  {
    label,
    placeholder,
    initialText = "",
    onTextChange,
    onSend,
    attachments = [],
    onAttachFiles,
    onRemoveAttachment,
    accept,
    onMentionQuery,
    onEmojiQuery,
    suggestionsOpen,
    onSuggestionKey,
    onEmoji,
    onClips,
    onSound,
    onEditLast,
    disabled = false,
    disabledReason,
    sending: sendingProp,
    error: errorProp,
    draftHint,
    maxRows = 8,
    className,
  },
  ref,
) {
  const errorId = `bbcmp${useId().replace(/:/g, "")}`;
  const isDesktop = useIsDesktop();
  const input = useRef<ChatInputHandle>(null);
  const [hasText, setHasText] = useState(initialText.trim() !== "");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [editor, setEditor] = useState<ChatEditorHandle | null>(null);
  const [version, setVersion] = useState(0);

  const sending = sendingProp ?? busy;
  const error = errorProp !== undefined ? errorProp : failure;
  const allowed = canSend({ disabled, sending, attachments, hasText });

  useImperativeHandle(ref, () => ({
    focus: () => input.current?.focus(),
    insertText: (text) => input.current?.insertText(text),
    completeMention: (handle) => input.current?.completeMention(handle),
    completeEmoji: (emoji) => input.current?.completeEmoji(emoji),
  }));

  const send = useCallback(async () => {
    const box = input.current;
    if (!box) return;
    setFailure(null);
    const outcome = await runSend({
      allowed,
      text: box.getText(),
      ids: readyAttachmentIds(attachments),
      onSend,
      clear: () => {
        box.clear();
        setHasText(false);
        onTextChange?.("");
      },
      setBusy,
    });
    if (outcome.status === "failed") setFailure(outcome.message);
    if (outcome.status !== "skipped") box.focus();
  }, [allowed, attachments, onSend, onTextChange]);

  // The editor calls onSubmit from a stable closure, so it reads the latest send through a ref.
  const sendRef = useRef(send);
  sendRef.current = send;
  const onSubmit = useCallback(() => void sendRef.current(), []);

  const onChange = useCallback(
    (text: string, isEmpty: boolean) => {
      setHasText(!isEmpty && text.trim() !== "");
      setVersion((v) => v + 1);
      setFailure(null);
      onTextChange?.(text);
    },
    [onTextChange],
  );

  const takeFiles = (files: File[]): boolean => {
    if (!onAttachFiles || disabled || files.length === 0) return false;
    onAttachFiles(files);
    return true;
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    if (takeFiles(Array.from(event.dataTransfer.files))) event.preventDefault();
  };

  const startMention = () => {
    const box = input.current;
    if (!box) return;
    const text = box.getText();
    // "@" needs a space or the start of the line before it to open the people menu.
    box.focus();
    box.insertText(text === "" || /\s$/.test(text) ? "@" : " @");
  };

  return (
    <div
      className={cx("bb-composer bb-cut group w-full", disabled && "cursor-not-allowed bg-surface-raised", className)}
      onDragOver={(e) => {
        if (onAttachFiles && e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={onDrop}
    >
      {isDesktop && !disabled && editor && (
        <div className="bb-composer__format hidden group-focus-within:flex">
          <ChatFormatBar handle={editor} version={version} disabled={disabled} />
        </div>
      )}

      <AttachmentChips attachments={attachments} onRemove={onRemoveAttachment} />

      <ChatInput
        ref={input}
        label={label}
        placeholder={disabled ? (disabledReason ?? "You cannot post here") : (placeholder ?? label)}
        initialText={initialText}
        disabled={disabled}
        maxRows={maxRows}
        onChange={onChange}
        onSubmit={onSubmit}
        onEditLast={onEditLast}
        onMentionQuery={onMentionQuery}
        onEmojiQuery={onEmojiQuery}
        suggestionsOpen={suggestionsOpen}
        onSuggestionKey={onSuggestionKey}
        onPasteFiles={takeFiles}
        onSelectionChange={() => setVersion((v) => v + 1)}
        onEditorChange={setEditor}
      />

      <div className="bb-composer__bar flex-wrap">
        <ComposerButtons
          disabled={disabled}
          accept={accept}
          onAttachFiles={onAttachFiles}
          onMention={onMentionQuery ? startMention : undefined}
          onEmoji={onEmoji}
          onClips={onClips}
          onSound={onSound}
        />
        <span className="bb-spacer" />
        {draftHint && (
          <span className="bb-composer__hint" role="status">
            {draftHint}
          </span>
        )}
        {!disabled && <span className="bb-composer__hint hidden sm:inline">Shift+Enter for a new line</span>}
        <Tooltip content="Send" shortcut="Enter" describe={false}>
          <button
            type="button"
            className="bb-btn bb-btn--solid bb-composer__send"
            aria-label={sending ? "Sending" : "Send"}
            aria-busy={sending || undefined}
            disabled={!allowed}
            onClick={() => void send()}
          >
            {sending ? <span className="bb-spin" aria-hidden /> : <SendHorizontal className="bb-ico" aria-hidden />}
          </button>
        </Tooltip>
      </div>

      {error && (
        <div className="px-3.5 pb-2.5">
          <p id={errorId} className="bb-field__error m-0" role="alert">
            <CircleAlert className="bb-ico" aria-hidden />
            {error}
          </p>
        </div>
      )}
    </div>
  );
});
