"use client";

import type { Editor } from "@tiptap/core";
import { useEditor } from "@tiptap/react";
import { useMemo, useRef } from "react";
import { droppedImages, pastedImages } from "@/shared/files/images";
import { createExtensions, type RichEditorMode } from "./extensions";
import { clipboardToMarkdown, isSafeLink, plainToContent, toMarkdown } from "./markdown-bridge";

export interface UseRichEditorOptions {
  mode: RichEditorMode;
  initialMarkdown: string;
  label: string;
  placeholder?: string;
  readOnly: boolean;
  autoFocus: boolean;
  onChange: (markdown: string) => void;
  onLinkShortcut: () => void;
  /** Takes pasted and dropped pictures. `at` is where in the text they were dropped. */
  onImages?: (files: File[], at?: number) => void;
}

/** Sets up the editor: note extension set, Markdown in and out, paste handling, link opening. */
export function useRichEditor(options: UseRichEditorOptions): Editor | null {
  const latest = useRef(options);
  latest.current = options;
  const editorRef = useRef<Editor | null>(null);

  // The extension set is fixed for the life of the editor; callbacks go through `latest`.
  const extensions = useMemo(
    () =>
      createExtensions({
        mode: options.mode,
        placeholder: options.placeholder,
        onLinkShortcut: () => latest.current.onLinkShortcut(),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- placeholder is read once; the mode never changes
    [options.mode],
  );

  const editor = useEditor({
    extensions,
    content: options.initialMarkdown,
    contentType: "markdown",
    editable: !options.readOnly,
    autofocus: options.autoFocus ? "end" : false,
    immediatelyRender: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": options.label,
        "aria-readonly": options.readOnly ? "true" : "false",
        spellcheck: "true",
        class: "bb-mdoc bb-rich__content",
      },
      handleDOMEvents: {
        // Links open in a new tab on Ctrl or Cmd + click (and on plain click when read only).
        click: (view, event) => {
          const anchor = (event.target as HTMLElement | null)?.closest?.("a");
          const href = anchor?.getAttribute("href");
          if (!href || !isSafeLink(href)) return false;
          if (view.editable && !(event.ctrlKey || event.metaKey)) return false;
          event.preventDefault();
          window.open(href, "_blank", "noopener,noreferrer");
          return true;
        },
      },
      handlePaste: (_view, event) => {
        const instance = editorRef.current;
        const data = event.clipboardData;
        if (!instance || !data) return false;
        const images = latest.current.onImages ? pastedImages(data) : [];
        if (images.length) {
          latest.current.onImages?.(images);
          return true;
        }
        if (instance.isActive("codeBlock")) return false;
        const { kind, markdown } = clipboardToMarkdown({ text: data.getData("text/plain"), html: data.getData("text/html") || undefined });
        if (kind === "plain") {
          // Plain prose, or HTML with no real formatting: paste the text and drop any hidden HTML.
          if (!data.getData("text/html")) return false;
          return instance.commands.insertContent(plainToContent(markdown));
        }
        return instance.commands.insertContent(markdown, { contentType: "markdown" });
      },
      handleDrop: (view, event, _slice, moved) => {
        const images = moved || !latest.current.onImages ? [] : droppedImages(event.dataTransfer);
        if (images.length === 0) return false;
        event.preventDefault();
        latest.current.onImages?.(images, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos);
        return true;
      },
    },
    onCreate: ({ editor: created }) => {
      editorRef.current = created;
    },
    onUpdate: ({ editor: changed }) => latest.current.onChange(toMarkdown(changed)),
  });
  editorRef.current = editor;
  return editor;
}
