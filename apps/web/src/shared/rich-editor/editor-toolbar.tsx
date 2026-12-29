"use client";

import type { Editor } from "@tiptap/core";
import { useEditorState } from "@tiptap/react";
import {
  Bold,
  ChevronDown,
  Code,
  Image as ImageIcon,
  ListOrdered,
  Italic,
  Table2,
  Link as LinkIcon,
  List,
  ListChecks,
  Minus,
  Quote,
  ScrollText,
  Strikethrough,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { forwardRef, useEffect, useRef, type KeyboardEvent } from "react";
import { Button, IconButton, Kbd, Menu, type MenuEntry } from "@big-brain/ui";
import { TableMenu } from "./table-menu";

/** Redo is Undo mirrored: the icon vocabulary has no redo arrow. */
const Redo2 = forwardRef<SVGSVGElement, Parameters<LucideIcon>[0]>(function Redo2(props, ref) {
  return <Undo2 ref={ref} {...props} style={{ ...props.style, transform: "scaleX(-1)" }} />;
}) as LucideIcon;

export interface EditorToolbarProps {
  editor: Editor;
  sourceMode: boolean;
  linkOpen: boolean;
  onToggleSource: () => void;
  onToggleLink: () => void;
  /** Opens the picture picker. Left out where the text cannot hold pictures. */
  onAddImage?: () => void;
}

/** "Mod" is Control or Command; aria-keyshortcuts lists both. */
function aria(keys: string[]): string {
  const join = (mod: string) => keys.map((k) => (k === "Mod" ? mod : k)).join("+");
  return `${join("Control")} ${join("Meta")}`;
}

const noFocusSteal = { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() };

function useToolbarState(editor: Editor) {
  return useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      strike: e.isActive("strike"),
      code: e.isActive("code"),
      codeBlock: e.isActive("codeBlock"),
      quote: e.isActive("blockquote"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      link: e.isActive("link"),
      table: e.isActive("table"),
      h1: e.isActive("heading", { level: 1 }),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
}

/** Fixed formatting row. Arrow keys move between buttons (one tab stop); it wraps on narrow screens. */
export function EditorToolbar({ editor, sourceMode, linkOpen, onToggleSource, onToggleLink, onAddImage }: EditorToolbarProps) {
  const s = useToolbarState(editor);
  const root = useRef<HTMLDivElement>(null);
  const off = sourceMode;

  // One tab stop for the whole toolbar (roving tabindex), set on the DOM so every button type takes part.
  useEffect(() => {
    const buttons = Array.from(root.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const active = buttons.find((b) => b.dataset.roving === "on") ?? buttons.find((b) => !b.disabled);
    buttons.forEach((b) => {
      b.tabIndex = b === active ? 0 : -1;
      b.dataset.roving = b === active ? "on" : "off";
    });
  });

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = ["ArrowLeft", "ArrowRight", "Home", "End"];
    if (!keys.includes(event.key) || (event.target as HTMLElement).closest("[role=menu]")) return;
    const buttons = Array.from(root.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    event.preventDefault();
    const next =
      event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + buttons.length) % buttons.length;
    root.current?.querySelectorAll("button").forEach((b) => {
      b.dataset.roving = "off";
      b.tabIndex = -1;
    });
    const target = buttons[next]!;
    target.dataset.roving = "on";
    target.tabIndex = 0;
    target.focus();
  };

  const chain = () => editor.chain().focus();
  const headingLabel = s.h1 ? "Heading 1" : s.h2 ? "Heading 2" : s.h3 ? "Heading 3" : "Paragraph";
  const level = (n: 1 | 2 | 3) => () => chain().toggleHeading({ level: n }).run();
  const headings: MenuEntry[] = [
    { id: "p", kind: "radio", label: "Paragraph", checked: headingLabel === "Paragraph", onSelect: () => chain().setParagraph().run() },
    { id: "h1", kind: "radio", label: "Heading 1", checked: s.h1, onSelect: level(1) },
    { id: "h2", kind: "radio", label: "Heading 2", checked: s.h2, onSelect: level(2) },
    { id: "h3", kind: "radio", label: "Heading 3", checked: s.h3, onSelect: level(3) },
  ];

  const tool = (label: string, icon: LucideIcon, pressed: boolean, keys: string[] | undefined, run: () => void, disabled = off) => (
    <IconButton
      label={label}
      icon={icon}
      size="sm"
      pressed={pressed}
      disabled={disabled}
      tooltip={keys ? <>{label} {keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</> : label}
      aria-keyshortcuts={keys ? aria(keys) : undefined}
      onClick={run}
      {...noFocusSteal}
    />
  );
  const sep = <span className="bb-rich__sep" role="separator" aria-orientation="vertical" />;

  return (
    <div ref={root} className="bb-rich__toolbar" role="toolbar" aria-label="Formatting" aria-orientation="horizontal" onKeyDown={onKeyDown}>
      <Menu
        label="Text style"
        items={headings}
        trigger={
          <Button type="button" size="sm" variant="ghost" aria-label={`Text style: ${headingLabel}`} disabled={off} className="bb-rich__style" {...noFocusSteal}>
            <span>{headingLabel}</span>
            <ChevronDown className="bb-ico" aria-hidden />
          </Button>
        }
      />
      {sep}
      {tool("Bold", Bold, s.bold, ["Mod", "B"], () => chain().toggleBold().run())}
      {tool("Italic", Italic, s.italic, ["Mod", "I"], () => chain().toggleItalic().run())}
      {tool("Strikethrough", Strikethrough, s.strike, ["Mod", "Shift", "X"], () => chain().toggleStrike().run())}
      {tool("Inline code", Code, s.code, ["Mod", "E"], () => chain().toggleCode().run())}
      {sep}
      {tool("Bulleted list", List, s.bullet, ["Mod", "Shift", "8"], () => chain().toggleBulletList().run())}
      {tool("Numbered list", ListOrdered, s.ordered, ["Mod", "Shift", "7"], () => chain().toggleOrderedList().run())}
      {tool("Task list", ListChecks, s.task, ["Mod", "Shift", "9"], () => chain().toggleTaskList().run())}
      {tool("Quote", Quote, s.quote, ["Mod", "Shift", "B"], () => chain().toggleBlockquote().run())}
      {tool("Code block", ScrollText, s.codeBlock, ["Mod", "Alt", "C"], () => chain().toggleCodeBlock().run())}
      {sep}
      {tool("Link", LinkIcon, s.link || linkOpen, ["Mod", "K"], onToggleLink)}
      {onAddImage ? tool("Add image", ImageIcon, false, undefined, onAddImage) : null}
      {s.table && !off ? (
        <TableMenu editor={editor} />
      ) : (
        tool("Insert table", Table2, false, undefined, () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())
      )}
      {tool("Divider", Minus, false, undefined, () => chain().setHorizontalRule().run())}
      {sep}
      {tool("Undo", Undo2, false, ["Mod", "Z"], () => chain().undo().run(), off || !s.canUndo)}
      {tool("Redo", Redo2, false, ["Mod", "Shift", "Z"], () => chain().redo().run(), off || !s.canRedo)}
      <span className="bb-rich__grow" />
      <Button type="button" size="sm" variant="ghost" icon={Code} aria-pressed={sourceMode} className="bb-rich__source" onClick={onToggleSource}>
        View source
      </Button>
    </div>
  );
}
