"use client";

import type { Editor } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { caretToEnd, createChatHandle, editorText, replaceText } from "./chat-editor-handle";
import type { ChatEditorHandle, ChatEditorProps } from "./chat-editor-types";
import { createChatExtensions } from "./chat-extensions";
import { chatTextToDoc } from "./chat-format";
import { handleChatKey } from "./chat-keys";
import { handleChatPaste } from "./chat-paste";
import { caretQueries } from "./chat-suggest";
import { LinkBar } from "./link-bar";
import { isSafeLink } from "./markdown-bridge";

export type { ChatEditorHandle, ChatEditorProps, ChatFormat, ChatSuggestionKey } from "./chat-editor-types";

/**
 * The compact chat editing surface: one line that grows to maxRows. It reads and writes the chat text format
 * (packages/shared/src/message-text.ts). The composer around it owns attach, send, drafts and the suggestion pickers.
 */
export function ChatEditor(props: ChatEditorProps) {
  const { disabled = false, maxRows = 8, autoFocus = false, className, resetKey, initialText = "" } = props;
  const latest = useRef(props);
  latest.current = props;
  const [linkOpen, setLinkOpen] = useState(false);
  const editorRef = useRef<Editor | null>(null);
  const lastMention = useRef<string | null>(null);
  const lastEmoji = useRef<string | null>(null);

  const toggleLink = useCallback(() => setLinkOpen((open) => !open), []);
  // The extension set is fixed for the life of the editor; callbacks and the placeholder go through `latest`.
  const extensions = useMemo(
    () => createChatExtensions({ placeholder: () => latest.current.placeholder ?? "", onLinkShortcut: toggleLink }),
    [toggleLink],
  );

  const editor = useEditor({
    extensions,
    content: chatTextToDoc(initialText),
    editable: !disabled,
    autofocus: autoFocus ? "end" : false,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: () => ({
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": latest.current.label,
        "aria-disabled": latest.current.disabled ? "true" : "false",
        spellcheck: "true",
        class: "bb-chated__content",
      }),
      handleKeyDown: (view, event) => (editorRef.current ? handleChatKey(editorRef.current, event, latest.current) : false),
      handlePaste: (_view, event) => (editorRef.current ? handleChatPaste(editorRef.current, event, latest.current.onPasteFiles) : false),
      handleDrop: (_view, event) => {
        const files = Array.from(event.dataTransfer?.files ?? []);
        if (!files.length || !latest.current.onPasteFiles?.(files)) return false;
        event.preventDefault();
        return true;
      },
      handleDOMEvents: {
        // Ctrl or Cmd + click opens a link in a new tab; a plain click puts the caret in it.
        click: (view, event) => {
          const href = (event.target as HTMLElement | null)?.closest?.("a")?.getAttribute("href");
          if (!href || !isSafeLink(href) || !(event.ctrlKey || event.metaKey)) return false;
          event.preventDefault();
          window.open(href, "_blank", "noopener,noreferrer");
          return true;
        },
      },
    },
    onCreate: ({ editor: created }) => {
      editorRef.current = created;
      caretToEnd(created);
    },
    onUpdate: ({ editor: changed }) => {
      const text = editorText(changed);
      latest.current.onChange(text, text === "");
    },
    onTransaction: ({ editor: changed, transaction }) => {
      if (!transaction.docChanged && !transaction.selectionSet && !transaction.storedMarksSet) return;
      const { mention, emoji } = caretQueries(changed.state);
      if (latest.current.onMentionQuery && mention !== lastMention.current) {
        lastMention.current = mention;
        latest.current.onMentionQuery(mention);
      }
      if (latest.current.onEmojiQuery && emoji !== lastEmoji.current) {
        lastEmoji.current = emoji;
        latest.current.onEmojiQuery(emoji);
      }
      latest.current.onSelectionChange?.();
    },
    onFocus: () => latest.current.onFocus?.(),
    onBlur: () => latest.current.onBlur?.(),
  });
  editorRef.current = editor;

  useEffect(() => {
    editor?.setEditable(!disabled, false);
  }, [editor, disabled]);

  // Replace the content when the caller changes resetKey (not on the first render, and without onChange).
  const lastKey = useRef(resetKey);
  useEffect(() => {
    if (!editor || lastKey.current === resetKey) return;
    lastKey.current = resetKey;
    replaceText(editor, initialText, false);
  }, [editor, resetKey, initialText]);

  const ready = useRef<ChatEditorHandle | null>(null);
  useEffect(() => {
    if (!editor || ready.current) return;
    ready.current = createChatHandle(editor, toggleLink);
    latest.current.onReady?.(ready.current);
  }, [editor, toggleLink]);

  const style = { "--bb-chated-rows": maxRows } as CSSProperties;
  return (
    <div className={`bb-chated ${className ?? ""}`.trim()} data-disabled={disabled || undefined} style={style} aria-busy={editor ? undefined : "true"}>
      {editor && linkOpen && !disabled ? (
        <div className="bb-chated__link">
          <LinkBar editor={editor} onClose={() => setLinkOpen(false)} />
        </div>
      ) : null}
      <EditorContent editor={editor} className="bb-chated__surface" />
    </div>
  );
}
