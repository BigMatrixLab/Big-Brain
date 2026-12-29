import type { Editor } from "@tiptap/core";
import { noteImageFileId } from "@big-brain/shared";
import { pasteToMarkdown } from "../markdown/html-to-markdown";

/**
 * Markdown bridge between the editor and the stored note text.
 *
 * Normalisation rules (what the editor writes back, so Markdown in is not always byte-for-byte out):
 *  1. Bullets use "-" (also for "*" and "+"). Ordered lists use "1." with real numbering ("1.", "2.", ...).
 *  2. Tasks are "- [ ]" and "- [x]".
 *  3. Bold is "**x**", italic "*x*", strike "~~x~~", inline code "`x`". "_x_" and "__x__" become "*x*" and "**x**".
 *  4. Headings are ATX ("# x"); setext headings ("x" over "===") become ATX.
 *  5. Blocks are separated by exactly one blank line; tight lists stay tight. Trailing spaces and extra blank lines go.
 *  6. Tables are GFM with a header row; column padding is the editor's own (cells are padded to equal width).
 *  7. Fenced code keeps its language; a fence is lengthened when the code contains backticks. "~~~" becomes "```".
 *  8. A divider is "---". Hard line breaks inside a paragraph are written as a trailing backslash or two spaces by the library.
 *  9. Underline does not exist in notes (GFM has no underline and raw HTML is not allowed), so it is dropped.
 * 10. Raw HTML is never kept as HTML: it stays visible as text.
 * 11. A document with only empty paragraphs is "".
 */

const SAFE_LINK = /^(https?:|mailto:)/i;
const SAFE_IMAGE = /^https:\/\//i;

/** Only http, https and mailto links are allowed (same list as the reader). */
export function isSafeLink(url: string): boolean {
  return SAFE_LINK.test(url.trim());
}

/** Images by https link, and the note's own stored pictures. */
export function isSafeImage(url: string): boolean {
  return SAFE_IMAGE.test(url.trim()) || noteImageFileId(url) !== null;
}

/**
 * Turns what a person typed in the link field into a safe URL, or null when it cannot be one.
 * "example.com" becomes "https://example.com"; "name@example.com" becomes "mailto:name@example.com".
 */
export function normalizeLinkUrl(input: string): string | null {
  const value = input.trim();
  if (!value || /\s/.test(value)) return null;
  if (isSafeLink(value)) return value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return null;
  if (/^[^@/\\]+@[^@/\\]+\.[^@/\\]+$/.test(value)) return `mailto:${value}`;
  return `https://${value.replace(/^\/+/, "")}`;
}

/** Markdown out of the editor: an empty document is "", and there is no trailing newline. */
export function toMarkdown(editor: Pick<Editor, "getMarkdown">): string {
  return normalizeOutput(editor.getMarkdown());
}

export function normalizeOutput(markdown: string): string {
  const text = markdown.replace(/\r\n?/g, "\n").replace(/ /g, " ").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\s+$/g, "");
  return text.trim() === "" ? "" : text;
}

const MARKDOWN_SIGNS: RegExp[] = [
  /^ {0,3}#{1,6}\s+\S/m, // heading
  /^\s*[-*+]\s+\S/m, // bullet
  /^\s*\d{1,9}[.)]\s+\S/m, // numbered
  /^\s*[-*+]\s+\[[ xX]\]\s/m, // task
  /^ {0,3}>\s?\S/m, // quote
  /^\s*(```|~~~)/m, // fence
  /^\s*\|.+\|\s*\n\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/m, // table
  /\*\*[^*\n]+\*\*/, // bold
  /(?<![\w*])~~[^~\n]+~~/, // strike
  /\[[^\]\n]+\]\((https?:|mailto:)[^)\s]+\)/i, // link
  /(?<!`)`[^`\n]+`(?!`)/, // inline code
  /^ {0,3}([-*_])( *\1){2,} *$/m, // divider
];

/** True when plain pasted text is probably Markdown, so it should become formatted content. */
export function looksLikeMarkdown(text: string): boolean {
  return MARKDOWN_SIGNS.some((sign) => sign.test(text));
}

export type PasteKind = "html" | "markdown" | "plain";

/** Decides how a paste is read: cleaned HTML, Markdown text, or plain text (kept as typed). */
export function clipboardToMarkdown(clipboard: { text: string; html?: string }): { kind: PasteKind; markdown: string } {
  const converted = pasteToMarkdown(clipboard);
  if (converted !== clipboard.text) return { kind: "html", markdown: converted };
  if (looksLikeMarkdown(clipboard.text)) return { kind: "markdown", markdown: clipboard.text };
  return { kind: "plain", markdown: clipboard.text };
}

type PlainContent = { type: "text"; text: string } | { type: "paragraph"; content?: Array<{ type: "text"; text: string }> };

/** Plain text as editor content (text nodes, never parsed as HTML or Markdown). One line stays inline. */
export function plainToContent(text: string): PlainContent | PlainContent[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines.length === 1) return { type: "text", text: lines[0]! };
  return lines.map((line) => (line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" }));
}

/** A node as the Markdown manager hands it to the text encoder. */
interface JsonNode {
  type?: string;
  marks?: Array<string | { type: string }>;
  content?: JsonNode[];
}

/** The parts of the library's Markdown manager that the text encoder uses (they are private in its typings). */
export interface TextEncodingManager {
  codeTypes: Set<string>;
  escapeMarkdownSyntax(text: string): string;
  encodeTextForMarkdown(text: string, node: JsonNode, parent?: JsonNode): string;
}

/**
 * How a text node is written as Markdown. The library turns every "&", "<" and ">" into entities, so the stored
 * note would read "5 &gt; 3". Here only what could be read back as markup is changed: "&" before an entity name,
 * "<" before a tag, and marks that would start a block ("# ", "- ", "1. ", ">") at the start of a line.
 */
export function encodeText(manager: TextEncodingManager, text: string, node: JsonNode, parent?: JsonNode): string {
  const inCode = (parent?.type != null && manager.codeTypes.has(parent.type)) || (node.marks ?? []).some((m) => manager.codeTypes.has(typeof m === "string" ? m : m.type));
  if (inCode) return text;
  const safe = manager.escapeMarkdownSyntax(text.replace(/&(?=#?\w+;)/g, "&amp;").replace(/<(?=[A-Za-z/!?])/g, "&lt;"));
  const siblings = parent?.content ?? [];
  const at = siblings.indexOf(node);
  const startsLine = at <= 0 || siblings[at - 1]?.type === "hardBreak";
  if (!startsLine) return safe;
  return safe
    .replace(/^(#{1,6})(?=\s|$)/, "\\$1")
    .replace(/^([-+])(?=\s)/, "\\$1")
    .replace(/^(\d{1,9})([.)])(?=\s)/, "$1\\$2")
    .replace(/^>/, "\\>")
    .replace(/^(?=-{3,}$)/, "\\");
}
