"use client";

import { EditorContent } from "@tiptap/react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { NOTE_IMAGE_MAX_BYTES, noteImageAlt, noteImageSrc } from "@big-brain/shared";
import { IMAGE_ACCEPT, imageProblem } from "@/shared/files/images";
import { EditorToolbar } from "./editor-toolbar";
import { LinkBar } from "./link-bar";
import { toMarkdown } from "./markdown-bridge";
import { useRichEditor } from "./use-rich-editor";

export interface RichEditorApi {
  getMarkdown: () => string;
  focus: () => void;
  setMarkdown: (md: string) => void;
  /** Adds pictures at the caret, as the toolbar button does. Does nothing without `uploadImage`. */
  addImages: (files: File[]) => void;
  /** Resolves when no picture is still uploading: their text is in by then. */
  settled: () => Promise<void>;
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
  /** Stores a picture and returns its file id. Given, the editor takes pictures by button, paste and drop. */
  uploadImage?: (file: File) => Promise<string>;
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
  uploadImage,
}: RichEditorProps) {
  const [sourceMode, setSourceMode] = useState(false);
  const [sourceText, setSourceText] = useState(initialMarkdown);
  const [linkOpen, setLinkOpen] = useState(false);
  const sourceRef = useRef(initialMarkdown);
  const sourceModeRef = useRef(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const uploadRef = useRef(uploadImage);
  uploadRef.current = uploadImage;
  const picker = useRef<HTMLInputElement>(null);
  const uploads = useRef(new Set<Promise<void>>());
  const [uploading, setUploading] = useState(0);
  const [imageError, setImageError] = useState<string | null>(null);
  const addImagesRef = useRef<(files: File[], at?: number) => void>(() => {});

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
    onImages: uploadImage ? (files, at) => addImagesRef.current(files, at) : undefined,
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

  addImagesRef.current = (files, at) => {
    if (!editor || !uploadRef.current || readOnly) return;
    const problems = files.map((f) => imageProblem(f, NOTE_IMAGE_MAX_BYTES));
    setImageError(problems.filter(Boolean).join(" ") || null);
    const ok = files.filter((_, i) => !problems[i]);
    if (ok.length === 0) return;
    // Typing goes on while a picture uploads, so its place in the text moves along with every change.
    let pos = at ?? editor.state.selection.to;
    const follow = ({ transaction }: { transaction: { mapping: { map: (p: number) => number } } }) => {
      pos = transaction.mapping.map(pos);
    };
    editor.on("transaction", follow);
    const run = async () => {
      for (const file of ok) {
        try {
          const fileId = await uploadRef.current!(file);
          if (editor.isDestroyed) return;
          const attrs = { src: noteImageSrc(fileId), alt: noteImageAlt(file.name) };
          if (sourceModeRef.current) {
            const text = `${sourceRef.current.trimEnd()}\n\n![${attrs.alt}](${attrs.src})`.trimStart();
            sourceRef.current = text;
            setSourceText(text);
            onChangeRef.current(text);
            continue;
          }
          const doc = editor.state.doc;
          let place = doc.resolve(Math.min(pos, doc.content.size));
          // Someone who typed on elsewhere meanwhile keeps their caret.
          const stayed = editor.state.selection.to === pos;
          // A picture gets a line of its own under the text it was added at, so it never splits a sentence. A table
          // cell is one line in Markdown: there it goes in the text.
          const inCell = place.depth > 0 && place.node(-1).type.name.startsWith("table");
          if (place.parent.isTextblock && place.parent.content.size > 0 && !inCell) place = doc.resolve(place.after());
          const image = { type: "image", attrs };
          editor.commands.insertContentAt(place.pos, place.parent.inlineContent ? image : { type: "paragraph", content: [image] }, { updateSelection: stayed });
          // The next picture goes after this one.
          pos = place.pos + (place.parent.inlineContent ? 1 : 2);
        } catch (err) {
          setImageError(`${file.name} was not added. ${err instanceof Error && err.message ? err.message : "Check your connection and try again."}`);
        }
      }
    };
    setUploading((n) => n + ok.length);
    const task = run().finally(() => {
      editor.off("transaction", follow);
      uploads.current.delete(task);
      setUploading((n) => n - ok.length);
    });
    uploads.current.add(task);
  };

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
      addImages: (files) => addImagesRef.current(files),
      settled: async () => {
        while (uploads.current.size) await Promise.all(uploads.current);
      },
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
          <EditorToolbar editor={editor} sourceMode={sourceMode} linkOpen={linkOpen} onToggleSource={toggleSource} onToggleLink={() => setLinkOpen((open) => !open)} onAddImage={uploadImage ? () => picker.current?.click() : undefined} />
          {linkOpen && !sourceMode ? <LinkBar editor={editor} onClose={() => setLinkOpen(false)} /> : null}
          {uploadImage ? (
            <>
              <input
                ref={picker}
                type="file"
                hidden
                multiple
                accept={IMAGE_ACCEPT}
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  if (files.length) addImagesRef.current(files);
                }}
              />
              <p className="bb-rich__status" role="status" data-shown={uploading > 0 || undefined}>
                {uploading > 0 ? (uploading === 1 ? "Uploading the image..." : `Uploading ${uploading} images...`) : null}
              </p>
              {imageError ? (
                <p className="bb-rich__status text-danger" data-shown role="alert">
                  {imageError}
                </p>
              ) : null}
            </>
          ) : null}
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
