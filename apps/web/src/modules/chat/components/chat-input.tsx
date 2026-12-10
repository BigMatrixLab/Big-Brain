"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { cx } from "@big-brain/ui";
import { LazyChatEditor } from "@/shared/rich-editor/chat-editor.lazy";
import type { ChatEditorHandle, ChatEditorProps, ChatSuggestionKey } from "@/shared/rich-editor/chat-editor";
import { EMOJI_AT_CARET, MENTION_AT_CARET, detectTriggers, keyIntent, replaceBeforeCaret } from "../lib/composer-logic";
import { isChatEditorLoaded, loadChatEditor } from "../lib/editor-module";

/** What the message box offers its owner, whether the editor or the plain box is showing. */
export interface ChatInputHandle {
  focus(): void;
  insertText(text: string): void;
  completeMention(handle: string): void;
  completeEmoji(emoji: string): void;
  getText(): string;
  clear(): void;
  /** The live editor, or null while the plain box stands in. */
  editor(): ChatEditorHandle | null;
}

export interface ChatInputProps
  extends Pick<
    ChatEditorProps,
    | "label"
    | "placeholder"
    | "initialText"
    | "disabled"
    | "maxRows"
    | "autoFocus"
    | "className"
    | "onChange"
    | "onSubmit"
    | "onCancel"
    | "onEditLast"
    | "onMentionQuery"
    | "onEmojiQuery"
    | "suggestionsOpen"
    | "onSuggestionKey"
    | "onPasteFiles"
    | "onSelectionChange"
    | "onFocus"
    | "onBlur"
  > {
  /** Called with the live editor once it is ready, and with null if the box goes back to plain. */
  onEditorChange?: (editor: ChatEditorHandle | null) => void;
}

/**
 * The text area of the message box. Until the editor chunk is ready a plain box of the same size
 * takes the typing; its text moves into the editor, so no key press is lost.
 */
export const ChatInput = forwardRef<ChatInputHandle, ChatInputProps>(function ChatInput(props, ref) {
  const { initialText = "", disabled, maxRows = 8, autoFocus, className, label, placeholder } = props;
  const [moduleReady, setModuleReady] = useState(isChatEditorLoaded());
  const [editor, setEditor] = useState<ChatEditorHandle | null>(null);
  const [plain, setPlain] = useState(initialText);
  const plainRef = useRef(initialText);
  const mountedWith = useRef(initialText);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const lastMention = useRef<string | null>(null);
  const lastEmoji = useRef<string | null>(null);
  const live = editor !== null;
  const propsRef = useRef(props);
  propsRef.current = props;

  useEffect(() => {
    if (moduleReady) return;
    let cancelled = false;
    loadChatEditor().then(
      () => !cancelled && setModuleReady(true),
      () => {}, // the plain box keeps working if the chunk cannot load
    );
    return () => {
      cancelled = true;
    };
  }, [moduleReady]);

  const setPlainText = useCallback((text: string) => {
    plainRef.current = text;
    setPlain(text);
  }, []);

  const checkTriggers = useCallback((text: string, caret: number) => {
    const { mention, emoji } = detectTriggers(text, caret);
    if (mention !== lastMention.current) {
      lastMention.current = mention;
      propsRef.current.onMentionQuery?.(mention);
    }
    if (emoji !== lastEmoji.current) {
      lastEmoji.current = emoji;
      propsRef.current.onEmojiQuery?.(emoji);
    }
  }, []);

  const afterPlainEdit = (text: string, caret: number) => {
    setPlainText(text);
    propsRef.current.onChange(text, text.trim() === "");
    checkTriggers(text, caret);
    requestAnimationFrame(() => {
      areaRef.current?.focus();
      areaRef.current?.setSelectionRange(caret, caret);
    });
  };

  useImperativeHandle(ref, () => ({
    focus: () => (editor ? editor.focus() : areaRef.current?.focus()),
    insertText: (text) => {
      if (editor) return editor.insertText(text);
      const el = areaRef.current;
      const start = el?.selectionStart ?? plainRef.current.length;
      const end = el?.selectionEnd ?? start;
      const value = plainRef.current;
      afterPlainEdit(value.slice(0, start) + text + value.slice(end), start + text.length);
    },
    completeMention: (handle) => {
      if (editor) return editor.completeMention(handle);
      const caret = areaRef.current?.selectionStart ?? plainRef.current.length;
      const next = replaceBeforeCaret(plainRef.current, caret, MENTION_AT_CARET, `@${handle} `);
      afterPlainEdit(next.value, next.caret);
    },
    completeEmoji: (emoji) => {
      if (editor) return editor.completeEmoji(emoji);
      const caret = areaRef.current?.selectionStart ?? plainRef.current.length;
      const next = replaceBeforeCaret(plainRef.current, caret, EMOJI_AT_CARET, emoji);
      afterPlainEdit(next.value, next.caret);
    },
    getText: () => (editor ? editor.getText() : plainRef.current),
    clear: () => {
      lastMention.current = null;
      lastEmoji.current = null;
      if (editor) editor.clear();
      setPlainText("");
    },
    editor: () => editor,
  }));

  // Grow the plain box with its text, like the editor does.
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el || live) return;
    const style = window.getComputedStyle(el);
    const line = parseFloat(style.lineHeight) || 22;
    const max = line * maxRows + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
    el.style.overflowY = el.scrollHeight > max ? "auto" : "hidden";
  }, [plain, live, maxRows]);

  useEffect(() => {
    // An edit box opens with the caret at the end of the text.
    const el = areaRef.current;
    if (el && autoFocus && window.matchMedia("(min-width: 768px)").matches) {
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    }
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onReady = (handle: ChatEditorHandle) => {
    const hadFocus = document.activeElement === areaRef.current;
    // Anything typed in the plain box while the editor loaded moves across.
    if (plainRef.current !== mountedWith.current) handle.setText(plainRef.current);
    setEditor(handle);
    propsRef.current.onEditorChange?.(handle);
    if (hadFocus) handle.focus();
  };

  const onPlainKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const intent = keyIntent(
      {
        key: event.key,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        ctrlKey: event.ctrlKey,
        metaKey: event.metaKey,
        composing: event.nativeEvent.isComposing,
      },
      {
        suggestionsOpen: Boolean(props.suggestionsOpen),
        empty: plainRef.current === "",
        canEditLast: Boolean(props.onEditLast),
        canCancel: Boolean(props.onCancel),
      },
    );
    if (!intent) return;
    event.preventDefault();
    if (intent === "suggestion") props.onSuggestionKey?.(event.key as ChatSuggestionKey);
    else if (intent === "submit") props.onSubmit();
    else if (intent === "cancel") {
      event.stopPropagation();
      props.onCancel?.();
    } else props.onEditLast?.();
  };

  const onPlainPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(event.clipboardData.files);
    if (files.length > 0 && props.onPasteFiles?.(files)) event.preventDefault();
  };

  return (
    <div className={cx("bb-chatinput min-h-12 [.bb-composer>&]:min-h-10", className)}>
      {!live && (
        <textarea
          ref={areaRef}
          aria-label={label}
          placeholder={placeholder ?? label}
          value={plain}
          rows={1}
          disabled={disabled}
          className="block focus-visible:shadow-none disabled:cursor-not-allowed"
          onChange={(e) => {
            setPlainText(e.target.value);
            props.onChange(e.target.value, e.target.value.trim() === "");
            checkTriggers(e.target.value, e.target.selectionStart);
          }}
          onKeyDown={onPlainKeyDown}
          onPaste={onPlainPaste}
          onSelect={(e) => checkTriggers(e.currentTarget.value, e.currentTarget.selectionStart)}
          onFocus={props.onFocus}
          onBlur={() => {
            if (!props.suggestionsOpen) checkTriggers("", 0);
            props.onBlur?.();
          }}
        />
      )}
      {moduleReady && (
        <div className={live ? undefined : "hidden"}>
          <LazyChatEditor
            label={label}
            placeholder={placeholder}
            initialText={initialText}
            disabled={disabled}
            maxRows={maxRows}
            // Stable callbacks that read the latest props, so the editor never holds a stale one.
            onChange={(text, isEmpty) => propsRef.current.onChange(text, isEmpty)}
            onSubmit={() => propsRef.current.onSubmit()}
            onCancel={props.onCancel ? () => propsRef.current.onCancel?.() : undefined}
            onEditLast={props.onEditLast ? () => propsRef.current.onEditLast?.() : undefined}
            onMentionQuery={props.onMentionQuery ? (q) => propsRef.current.onMentionQuery?.(q) : undefined}
            onEmojiQuery={props.onEmojiQuery ? (q) => propsRef.current.onEmojiQuery?.(q) : undefined}
            suggestionsOpen={props.suggestionsOpen}
            onSuggestionKey={(key) => propsRef.current.onSuggestionKey?.(key)}
            onPasteFiles={props.onPasteFiles ? (files) => propsRef.current.onPasteFiles?.(files) ?? false : undefined}
            onSelectionChange={() => propsRef.current.onSelectionChange?.()}
            onFocus={() => propsRef.current.onFocus?.()}
            onBlur={() => propsRef.current.onBlur?.()}
            onReady={onReady}
          />
        </div>
      )}
    </div>
  );
});
