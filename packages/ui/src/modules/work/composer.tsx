import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import {
  AtSign,
  CircleAlert,
  FileText,
  Link as LinkIcon,
  List,
  Paperclip,
  SendHorizontal,
  SmilePlus,
  Volume2,
  X,
} from "lucide-react";
import { cx } from "../../lib/cx";
import { IconButton } from "../../actions/icon-button";
import { Tooltip } from "../../actions/tooltip";
import { useControllableValue } from "../../forms/use-controllable";

export interface ComposerAttachment {
  id: string;
  name: string;
  /** "uploading" shows a spinner; "failed" says so in red. Only "ready" files (or no status) are sent. */
  status?: "uploading" | "ready" | "failed";
}

/** Keys the composer hands to an open mention or emoji menu instead of acting on them. */
export type ComposerSuggestionKey = "ArrowUp" | "ArrowDown" | "Enter" | "Tab" | "Escape";

export interface ComposerHandle {
  focus: () => void;
  /** Inserts text at the caret. */
  insertText: (text: string) => void;
  /** Replaces the "@query" being typed with "@handle " (after a person is picked). */
  completeMention: (handle: string) => void;
  /** Replaces the ":query" being typed with the emoji. */
  completeEmoji: (emoji: string) => void;
  /** The current text and selection, or null before the text area exists. */
  getSelection: () => { value: string; start: number; end: number } | null;
  /** Sets the text and selects start..end, focusing the box. Use for programmatic edits such as formatting. */
  applyEdit: (edit: { value: string; selectionStart: number; selectionEnd: number }) => void;
}

export interface ComposerProps {
  /** Names the text area: "Message #lab-general". Also the placeholder unless one is given. */
  label: string;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /**
   * Sends the message. Return a promise to show the sending state: the text clears
   * when it resolves and stays, with the error, when it rejects.
   */
  onSend: (text: string, attachmentIds: string[]) => void | Promise<void>;
  /** Files chosen for this message, shown as removable chips above the text. */
  attachments?: ComposerAttachment[];
  /** Shows Attach file and accepts pasted or dropped files. */
  onAttachFiles?: (files: File[]) => void;
  onRemoveAttachment?: (id: string) => void;
  /** Accept list for the file picker, for example "image/*,.pdf". */
  accept?: string;
  /** Called with the text after "@" while someone types a mention, and null when they stop. Shows Mention someone. */
  onMentionQuery?: (query: string | null) => void;
  /** Hides the Mention someone button; typing @ still opens the list. For small boxes such as card comments. */
  hideMentionButton?: boolean;
  /** Called with the text after ":" while someone types an emoji name, and null when they stop. */
  onEmojiQuery?: (query: string | null) => void;
  /** True while the page shows a mention or emoji menu: arrow keys, Enter, Tab and Escape go to `onSuggestionKey`. */
  suggestionsOpen?: boolean;
  onSuggestionKey?: (key: ComposerSuggestionKey) => void;
  /** Shows the Emoji button. */
  onEmoji?: () => void;
  /** Shows the GIF button. */
  onGif?: () => void;
  /** Shows the Sound effect button. */
  onSound?: () => void;
  /**
   * Runs first on every key press in the text area (after the suggestion menu and IME checks).
   * Call `event.preventDefault()` to claim the key; the composer then skips its own handling, Enter included.
   */
  onTextKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  /** Runs first on paste. Call `event.preventDefault()` to claim it. */
  onTextPaste?: (event: ClipboardEvent<HTMLTextAreaElement>) => void;
  /** Formatting row: on focus (default), always, or never. */
  formatBar?: "focus" | "always" | "never";
  /** The person may not post here. Say why in `disabledReason`. */
  disabled?: boolean;
  /** "Only admins can post in #announcements". Replaces the placeholder. */
  disabledReason?: string;
  /** Controlled sending state, for pages that track it themselves. */
  sending?: boolean;
  /** Controlled error, for example "Message not sent. Check your connection and press Enter to try again." */
  error?: string | null;
  /** "Draft restored" or "Draft saved". Shown in the bar. */
  draftHint?: string;
  /** Rows the text grows to before it scrolls. Default 8. */
  maxRows?: number;
  className?: string;
}

const MENTION_AT_CARET = /(^|\s)@([\p{L}\p{N}_.-]*)$/u;
const EMOJI_AT_CARET = /(^|\s):([a-z0-9_+-]+)$/i;

/** Message input with formatting, mentions, files and Send. Spec: design/components/standard/Composer. */
export const Composer = forwardRef<ComposerHandle, ComposerProps>(function Composer(
  {
    label,
    placeholder,
    value: valueProp,
    defaultValue = "",
    onValueChange,
    onSend,
    attachments = [],
    onAttachFiles,
    onRemoveAttachment,
    accept,
    onMentionQuery,
    hideMentionButton,
    onEmojiQuery,
    suggestionsOpen,
    onSuggestionKey,
    onEmoji,
    onGif,
    onSound,
    onTextKeyDown,
    onTextPaste,
    formatBar = "focus",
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
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [value, setValueInner] = useControllableValue(valueProp, defaultValue);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const pendingSelection = useRef<[number, number] | null>(null);
  const lastMention = useRef<string | null>(null);
  const lastEmoji = useRef<string | null>(null);

  const sending = sendingProp ?? busy;
  const error = errorProp !== undefined ? errorProp : failure;
  const readyIds = attachments.filter((a) => !a.status || a.status === "ready").map((a) => a.id);
  const uploading = attachments.some((a) => a.status === "uploading");
  const canSend = !disabled && !sending && !uploading && (value.trim().length > 0 || readyIds.length > 0);

  const setValue = useCallback(
    (next: string, selection?: [number, number]) => {
      setValueInner(next);
      onValueChange?.(next);
      if (selection) pendingSelection.current = selection;
    },
    [setValueInner, onValueChange],
  );

  // Grow with the text up to maxRows, then scroll.
  const resize = useCallback(() => {
    const el = areaRef.current;
    if (!el) return;
    const style = window.getComputedStyle(el);
    const line = parseFloat(style.lineHeight) || 22;
    const max = line * maxRows + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
  }, [maxRows]);

  // Line wrapping changes with the width (window resize, fonts loading), so measure again then.
  useEffect(() => {
    const el = areaRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const observer = new ResizeObserver(() => {
      if (el.clientWidth === width) return;
      width = el.clientWidth;
      resize();
    });
    observer.observe(el);
    void document.fonts?.ready.then(resize);
    return () => observer.disconnect();
  }, [resize]);

  useLayoutEffect(() => {
    resize();
    const el = areaRef.current;
    if (el && pendingSelection.current) {
      const [start, end] = pendingSelection.current;
      pendingSelection.current = null;
      el.focus();
      el.setSelectionRange(start, end);
    }
  }, [value, resize]);

  const checkTriggers = useCallback(
    (text: string, caret: number) => {
      const before = text.slice(0, caret);
      const mention = onMentionQuery ? (MENTION_AT_CARET.exec(before)?.[2] ?? null) : null;
      if (mention !== lastMention.current) {
        lastMention.current = mention;
        onMentionQuery?.(mention);
      }
      const emoji = onEmojiQuery ? (EMOJI_AT_CARET.exec(before)?.[2] ?? null) : null;
      if (emoji !== lastEmoji.current) {
        lastEmoji.current = emoji;
        onEmojiQuery?.(emoji);
      }
    },
    [onMentionQuery, onEmojiQuery],
  );

  const replaceBeforeCaret = (pattern: RegExp, replacement: string) => {
    const el = areaRef.current;
    const caret = el?.selectionStart ?? value.length;
    const before = value.slice(0, caret);
    const match = pattern.exec(before);
    if (!match) return insertAt(replacement, caret, caret);
    const start = caret - match[0].length + (match[1]?.length ?? 0);
    insertAt(replacement, start, caret);
  };

  const insertAt = (text: string, start: number, end: number) => {
    const next = value.slice(0, start) + text + value.slice(end);
    const caret = start + text.length;
    setValue(next, [caret, caret]);
    checkTriggers(next, caret);
  };

  const insertText = (text: string) => {
    const el = areaRef.current;
    insertAt(text, el?.selectionStart ?? value.length, el?.selectionEnd ?? value.length);
  };

  useImperativeHandle(ref, () => ({
    focus: () => areaRef.current?.focus(),
    insertText,
    completeMention: (handle: string) => replaceBeforeCaret(MENTION_AT_CARET, `@${handle} `),
    completeEmoji: (emoji: string) => replaceBeforeCaret(EMOJI_AT_CARET, emoji),
    getSelection: () => {
      const el = areaRef.current;
      return el ? { value: el.value, start: el.selectionStart, end: el.selectionEnd } : null;
    },
    applyEdit: (edit) => {
      setValue(edit.value, [edit.selectionStart, edit.selectionEnd]);
      checkTriggers(edit.value, edit.selectionEnd);
    },
  }));

  const send = async () => {
    if (!canSend) return;
    setFailure(null);
    const result = onSend(value.trim(), readyIds);
    lastMention.current = null;
    lastEmoji.current = null;
    if (!result || typeof (result as Promise<void>).then !== "function") {
      setValue("");
      return;
    }
    setBusy(true);
    try {
      await result;
      setValue("");
    } catch (err) {
      setFailure(
        err instanceof Error && err.message
          ? err.message
          : "Message not sent. Your text is still here; press Enter to try again.",
      );
    } finally {
      setBusy(false);
      areaRef.current?.focus();
    }
  };

  const wrapSelection = (before: string, after: string, placeholderText: string) => {
    const el = areaRef.current;
    if (!el) return;
    const { selectionStart: start, selectionEnd: end } = el;
    const selected = value.slice(start, end) || placeholderText;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    setValue(next, [start + before.length, start + before.length + selected.length]);
  };

  const bulletLines = () => {
    const el = areaRef.current;
    if (!el) return;
    const lineStart = value.lastIndexOf("\n", el.selectionStart - 1) + 1;
    const end = el.selectionEnd;
    const block = value.slice(lineStart, end);
    const bulleted = block
      .split("\n")
      .map((line) => (line.startsWith("- ") ? line : `- ${line}`))
      .join("\n");
    const next = value.slice(0, lineStart) + bulleted + value.slice(end);
    const caret = lineStart + bulleted.length;
    setValue(next, [caret, caret]);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (suggestionsOpen && ["ArrowUp", "ArrowDown", "Enter", "Tab", "Escape"].includes(event.key)) {
      event.preventDefault();
      onSuggestionKey?.(event.key as ComposerSuggestionKey);
      return;
    }
    onTextKeyDown?.(event);
    if (event.defaultPrevented) return;
    const mod = event.ctrlKey || event.metaKey;
    if (mod && formatBar !== "never" && (event.key === "b" || event.key === "i")) {
      event.preventDefault();
      if (event.key === "b") wrapSelection("**", "**", "bold text");
      else wrapSelection("_", "_", "italic text");
      return;
    }
    if (event.key === "Enter" && !event.shiftKey && !event.altKey && !mod) {
      event.preventDefault();
      void send();
    }
  };

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const next = event.target.value;
    setValue(next);
    if (failure && errorProp === undefined) setFailure(null);
    checkTriggers(next, event.target.selectionStart);
  };

  const takeFiles = (list: FileList | null | undefined) => {
    if (!onAttachFiles || disabled || !list || list.length === 0) return false;
    onAttachFiles(Array.from(list));
    return true;
  };

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    onTextPaste?.(event);
    if (event.defaultPrevented) return;
    if (event.clipboardData.files.length > 0 && takeFiles(event.clipboardData.files)) event.preventDefault();
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    if (event.dataTransfer.files.length > 0 && takeFiles(event.dataTransfer.files)) event.preventDefault();
  };

  const startMention = () => {
    const el = areaRef.current;
    const caret = el?.selectionStart ?? value.length;
    const needsSpace = caret > 0 && !/\s/.test(value.charAt(caret - 1));
    insertAt(needsSpace ? " @" : "@", caret, el?.selectionEnd ?? caret);
  };

  const formatButton = (name: string, glyph: "B" | "I", onClick: () => void, keys: string[]) => (
    <Tooltip content={name} shortcut={keys} describe={false}>
      <button
        type="button"
        className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm"
        aria-label={name}
        aria-keyshortcuts={`Control+${glyph}`}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
      >
        <span aria-hidden className={cx("text-[15px] leading-none", glyph === "B" ? "font-bold" : "italic")}>
          {glyph}
        </span>
      </button>
    </Tooltip>
  );

  return (
    <div
      className={cx("bb-composer bb-cut group w-full", disabled && "cursor-not-allowed bg-surface-raised", className)}
      onDragOver={(e) => {
        if (onAttachFiles && e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={onDrop}
    >
      {formatBar !== "never" && !disabled && (
        <div
          className={cx("bb-composer__format", formatBar === "focus" && "hidden group-focus-within:flex")}
          role="toolbar"
          aria-label="Formatting"
        >
          {formatButton("Bold", "B", () => wrapSelection("**", "**", "bold text"), ["Mod", "B"])}
          {formatButton("Italic", "I", () => wrapSelection("_", "_", "italic text"), ["Mod", "I"])}
          <IconButton
            label="Link"
            icon={LinkIcon}
            size="sm"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => wrapSelection("[", "](https://)", "link text")}
          />
          <IconButton
            label="Bulleted list"
            icon={List}
            size="sm"
            onMouseDown={(e) => e.preventDefault()}
            onClick={bulletLines}
          />
        </div>
      )}

      {attachments.length > 0 && (
        <div className="flex min-w-0 flex-wrap gap-1.5 px-3.5 pt-2" role="list" aria-label="Files to send">
          {attachments.map((file) => (
            <span
              key={file.id}
              role="listitem"
              className={cx("bb-chip min-w-0 max-w-full", file.status === "failed" && "text-danger")}
            >
              {file.status === "uploading" ? (
                <span className="bb-spin" aria-hidden />
              ) : (
                <FileText className="bb-ico" aria-hidden />
              )}
              <span className="min-w-0 truncate">{file.name}</span>
              {file.status === "uploading" && <span className="bb-muted">Uploading</span>}
              {file.status === "failed" && <span>Upload failed</span>}
              {onRemoveAttachment && (
                <button
                  type="button"
                  className="shrink-0"
                  aria-label={`Remove ${file.name}`}
                  title={`Remove ${file.name}`}
                  onClick={() => onRemoveAttachment(file.id)}
                >
                  <X className="bb-ico" aria-hidden />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      <textarea
        ref={areaRef}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        placeholder={disabled ? (disabledReason ?? "You cannot post here") : (placeholder ?? label)}
        value={value}
        rows={1}
        disabled={disabled}
        className="block focus-visible:shadow-none disabled:cursor-not-allowed"
        onChange={onChange}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onSelect={(e) => checkTriggers(e.currentTarget.value, e.currentTarget.selectionStart)}
        onBlur={() => {
          // Close any open suggestion menu when focus leaves, unless the page keeps it.
          if (!suggestionsOpen) checkTriggers("", 0);
        }}
      />

      <div className="bb-composer__bar flex-wrap">
        {onAttachFiles && (
          <>
            <IconButton
              label="Attach file"
              icon={Paperclip}
              size="sm"
              disabled={disabled}
              onClick={() => fileRef.current?.click()}
            />
            <input
              ref={fileRef}
              type="file"
              multiple
              accept={accept}
              className="bb-sr"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                takeFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </>
        )}
        {onMentionQuery && !hideMentionButton && (
          <IconButton label="Mention someone" icon={AtSign} size="sm" disabled={disabled} onClick={startMention} />
        )}
        {onEmoji && <IconButton label="Emoji" icon={SmilePlus} size="sm" disabled={disabled} onClick={onEmoji} />}
        {onGif && (
          <Tooltip content="GIF" describe={false}>
            <button
              type="button"
              className="bb-btn bb-btn--ghost bb-btn--sm"
              aria-label="GIF"
              disabled={disabled}
              onClick={onGif}
            >
              GIF
            </button>
          </Tooltip>
        )}
        {onSound && <IconButton label="Sound effect" icon={Volume2} size="sm" disabled={disabled} onClick={onSound} />}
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
            disabled={!canSend}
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
