import type { Editor, JSONContent } from "@tiptap/core";
import { isSafeHref } from "@big-brain/shared";
import { chatTextToDoc, plainToInline } from "./chat-format";
import { clipboardToMarkdown } from "./markdown-bridge";

const FENCE = /^ {0,3}(```|~~~)/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const TABLE_RULE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

/**
 * Markdown (from a paste, or from HTML turned into Markdown) restricted to the chat grammar:
 * headings become bold lines, table rows become plain "a | b" lines, task boxes and dividers go away,
 * images become links, nested or "+" and "1)" lists become flat "-" and "1." lists. Code fences are left alone.
 */
export function markdownToChatText(markdown: string): string {
  const out: string[] = [];
  let inFence = false;
  for (const raw of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    if (FENCE.test(raw)) {
      inFence = !inFence;
      out.push(raw.replace(/^ {0,3}~~~/, "```"));
      continue;
    }
    if (inFence) {
      out.push(raw);
      continue;
    }
    let line = raw;
    const heading = /^ {0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) line = heading[1] ? `**${(heading[1] as string).replace(/\*\*/g, "")}**` : "";
    else if (/^ {0,3}([-*_])( *\1){2,} *$/.test(line)) continue;
    else if (TABLE_RULE.test(line) && line.includes("-")) continue;
    else if (TABLE_ROW.test(line)) line = line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()).join(" | ");
    else {
      line = line
        .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, "- ")
        .replace(/^\s+([-*+])\s+(?=\S)/, "$1 ")
        .replace(/^\s+(\d{1,9})[.)]\s+(?=\S)/, "$1. ")
        .replace(/^(\d{1,9})\)\s+(?=\S)/, "$1. ")
        .replace(/^\+\s+(?=\S)/, "- ");
    }
    out.push(line.replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, (_m, alt: string, url: string) => `[${alt || url}](${url})`));
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}

/** Pasted content as editor nodes: one paragraph pastes inline, several blocks paste as blocks. */
export function pasteContent(text: string, html?: string): JSONContent[] {
  const { kind, markdown } = clipboardToMarkdown({ text, html });
  if (kind === "plain") return plainToInline(text);
  const blocks = chatTextToDoc(markdownToChatText(markdown)).content ?? [];
  if (blocks.length === 1 && blocks[0]?.type === "paragraph") return blocks[0].content ?? [];
  return blocks;
}

function filesOf(data: DataTransfer): File[] {
  const files = Array.from(data.files ?? []);
  if (files.length) return files;
  return Array.from(data.items ?? []).flatMap((item) => (item.kind === "file" ? [item.getAsFile()].filter((f): f is File => f !== null) : []));
}

/**
 * Paste rules for chat. Files go to `onPasteFiles` first. A web address pasted over selected text makes a link.
 * HTML or Markdown becomes formatted content in the chat set; plain text stays plain (newlines become hard breaks).
 * Raw HTML is never inserted. Code blocks keep the default paste (plain text).
 */
export function handleChatPaste(editor: Editor, event: ClipboardEvent, onPasteFiles?: (files: File[]) => boolean): boolean {
  const data = event.clipboardData;
  if (!data) return false;
  const files = filesOf(data);
  if (files.length && onPasteFiles?.(files)) {
    event.preventDefault();
    return true;
  }
  if (editor.isActive("codeBlock")) return false;
  const text = data.getData("text/plain");
  const html = data.getData("text/html") || undefined;
  if (!text && !html) return false;
  const url = text.trim();
  if (!editor.state.selection.empty && isSafeHref(url)) {
    event.preventDefault();
    return editor.chain().focus().setLink({ href: url }).run();
  }
  const content = pasteContent(text, html);
  if (content.length === 0) return false;
  event.preventDefault();
  return editor.chain().focus().insertContent(content).run();
}
