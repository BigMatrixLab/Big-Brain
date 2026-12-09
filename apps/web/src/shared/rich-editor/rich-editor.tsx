"use client";

import { EditorContent } from "@tiptap/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { EditorToolbar } from "./editor-toolbar";
import { LinkBar } from "./link-bar";
import { toMarkdown } from "./markdown-bridge";
import { useRichEditor } from "./use-rich-editor";

export interface RichEditorApi {
  getMarkdown: () => string;
  focus: () => void;
  setMarkdown: (md: string) => void;
}

export interface RichEditorProps {
  /** Markdown text to start with. */
  initialMarkdown: string;
  /** Changing this replaces the content with `initialMarkdown` (for example after Reload note). Default: never. */
  resetKey?: string | number;
  /** Called with the Markdown after every change (not on the first load). Debouncing is the caller's job. */
  onChange: (markdown: string) => void;
  /** Accessible name of the editing area, e.g. "Note text". */
  label: string;
  placeholder?: string;
  readOnly?: boolean;
  autoFocus?: boolean;
  /** "note" = full set (headings, tables, task lists, code blocks...). Leave room for "chat" later. */
  mode?: "note";
  className?: string;
  /** Called once with a handle: getMarkdown(), focus(), setMarkdown(md). */
  onReady?: (api: RichEditorApi) => void;
}

/** Rich text editor that reads and writes Markdown. Fixed toolbar on top, a surface that grows with its content below. */
export function RichEditor({
  initialMarkdown,
  resetKey,
  onChange,
  label,
  placeholder,
  readOnly = false,
  autoFocus = false,
  mode = "note",
  className,
  onReady,
}: RichEditorProps) {
  const [sourceMode, setSourceMode] = useState(false);
  const [sourceText, setSourceText] = useState(initialMarkdown);
  const [linkOpen, setLinkOpen] = useState(false);
  const sourceRef = useRef(initialMarkdown);
  const sourceModeRef = useRef(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const openLink = useCallback(() => setLinkOpen(true), []);
  const editor = useRichEditor({
    mode,
    initialMarkdown,
    label,
    placeholder,
    readOnly,
    autoFocus,
    onChange: (md) => onChangeRef.current(md),
    onLinkShortcut: openLink,
  });

  useEffect(() => {
    editor?.setEditable(!readOnly, false);
  }, [editor, readOnly]);

  const setMarkdown = useCallback(
    (md: string) => {
      sourceRef.current = md;
      setSourceText(md);
      editor?.commands.setContent(md, { contentType: "markdown", emitUpdate: false });
    },
    [editor],
  );

  // Replace the content when the caller changes resetKey (not on the first render).
  const lastKey = useRef(resetKey);
  useEffect(() => {
    if (lastKey.current === resetKey) return;
    lastKey.current = resetKey;
    setMarkdown(initialMarkdown);
  }, [resetKey, initialMarkdown, setMarkdown]);

  const ready = useRef(false);
  useEffect(() => {
    if (!editor || ready.current) return;
    ready.current = true;
    onReady?.({
      getMarkdown: () => (sourceModeRef.current ? sourceRef.current : toMarkdown(editor)),
      focus: () => (sourceModeRef.current ? area.current?.focus() : editor.commands.focus("end")),
      setMarkdown,
    });
  }, [editor, onReady, setMarkdown]);

  const toggleSource = () => {
    if (!editor) return;
    if (sourceMode) {
      // Back to the formatted view: load what was typed in the source box.
      editor.commands.setContent(sourceRef.current, { contentType: "markdown", emitUpdate: false });
    } else {
      const md = toMarkdown(editor);
      sourceRef.current = md;
      setSourceText(md);
      setLinkOpen(false);
    }
    sourceModeRef.current = !sourceMode;
    setSourceMode(!sourceMode);
  };

  // The source box grows with its text, like the formatted surface.
  useLayoutEffect(() => {
    const el = area.current;
    if (!sourceMode || !el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [sourceMode, sourceText]);

  if (!editor) return <div className={`bb-rich bb-rich--loading ${className ?? ""}`} aria-busy="true" />;

  return (
    <div className={`bb-rich ${className ?? ""}`.trim()} data-readonly={readOnly || undefined}>
      {readOnly ? null : (
        <div className="bb-rich__bar">
          <EditorToolbar editor={editor} sourceMode={sourceMode} linkOpen={linkOpen} onToggleSource={toggleSource} onToggleLink={() => setLinkOpen((open) => !open)} />
          {linkOpen && !sourceMode ? <LinkBar editor={editor} onClose={() => setLinkOpen(false)} /> : null}
        </div>
      )}
      {sourceMode ? (
        <textarea
          ref={area}
          className="bb-rich__source-area"
          aria-label={`${label} (Markdown source)`}
          spellCheck={false}
          value={sourceText}
          onChange={(e) => {
            sourceRef.current = e.target.value;
            setSourceText(e.target.value);
            onChange(e.target.value);
          }}
        />
      ) : (
        <EditorContent editor={editor} className="bb-rich__surface" />
      )}
    </div>
  );
}
