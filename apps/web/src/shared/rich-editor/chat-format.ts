import type { JSONContent } from "@tiptap/core";
import { parseMessageText, type MessageBlock, type MessageInline } from "@big-brain/shared";

/**
 * Chat text <-> editor document.
 *
 * The stored format is exactly what parseMessageText (packages/shared/src/message-text.ts) reads, so a message
 * typed here renders the same everywhere, and an old message opens in the editor as it was shown.
 * Reading goes through parseMessageText itself (its tree is turned into editor JSON), so there is one grammar.
 *
 * Normalisation rules (what getText writes back; the guarantee is parseMessageText(out) equals parseMessageText(in)):
 *  1. Text is trimmed. Empty paragraphs, empty list items, empty quotes and empty code blocks are dropped.
 *  2. Blocks are joined with one "\n". Two paragraphs (unless the second was started with Shift+Enter, which is "\n"), two quotes or two lists of the same kind get a blank
 *     line ("\n\n") between them, because the grammar would otherwise merge them. A Shift+Enter is "\n" inside a paragraph.
 *  3. Bold is "**x**", italic "*x*", underline "__x__", strike "~~x~~", code "`x`" (longer fence if the code has backticks).
 *     "_x_" and "*x*" both read as italic; "*x*" is written. Spaces at the edges of a mark are moved outside it.
 *  4. Plain characters that could start formatting (` * _ ~ [ ] and a backslash before punctuation) are escaped with a
 *     backslash only when needed. A line that would start a list, quote or fence in plain text gets a backslash.
 *  5. A link whose text is its own address is written as the bare address; otherwise "[text](address)".
 *     A link whose address cannot be written in either form (contains "(", ")", "[", "]" or a space) keeps only its text.
 *  6. Underline touching a letter or digit cannot be read back ("foo__bar__"), so that underline is dropped.
 *  7. Ordered lists are renumbered 1., 2., 3. A new line inside an inline code span becomes a space.
 *  8. A code line that is exactly three backticks gets a zero width space in front so it cannot close the block.
 *  9. Lists hold single lines only (the grammar has no nesting, no line breaks in an item).
 * 10. Plain URLs in text are written as they are and read back as links, as in every message.
 */

type Mark = { type: string; attrs?: Record<string, unknown> };

const MARK_ORDER = ["link", "bold", "italic", "underline", "strike", "code"] as const;
const rank = (type: string): number => {
  const at = MARK_ORDER.indexOf(type as (typeof MARK_ORDER)[number]);
  return at < 0 ? MARK_ORDER.length : at;
};

const EMPTY_DOC: JSONContent = { type: "doc", content: [{ type: "paragraph" }] };

// ---------------------------------------------------------------- text to document

function addMark(marks: Mark[], mark: Mark): Mark[] {
  return [...marks.filter((m) => m.type !== mark.type), mark].sort((a, b) => rank(a.type) - rank(b.type));
}

function leaf(node: JSONContent, marks: Mark[]): JSONContent {
  return marks.length ? { ...node, marks: marks.map((m) => ({ ...m })) } : node;
}

function inlineToJson(nodes: MessageInline[], marks: Mark[]): JSONContent[] {
  const out: JSONContent[] = [];
  for (const node of nodes) {
    switch (node.type) {
      case "text":
        if (node.text) out.push(leaf({ type: "text", text: node.text }, marks));
        break;
      case "lineBreak":
        out.push(leaf({ type: "hardBreak" }, marks));
        break;
      case "code":
        if (node.text) out.push(leaf({ type: "text", text: node.text }, addMark(marks, { type: "code" })));
        break;
      case "link":
        out.push(...inlineToJson(node.children, addMark(marks, { type: "link", attrs: { href: node.href } })));
        break;
      default:
        out.push(...inlineToJson(node.children, addMark(marks, { type: node.type })));
    }
  }
  return out;
}

function withContent(type: string, content: JSONContent[], attrs?: Record<string, unknown>): JSONContent {
  return { type, ...(attrs ? { attrs } : {}), ...(content.length ? { content } : {}) };
}

function blockToJson(block: MessageBlock): JSONContent {
  switch (block.type) {
    case "paragraph":
      return withContent("paragraph", inlineToJson(block.children, []));
    case "quote": {
      const inner = block.children.map(blockToJson);
      return { type: "blockquote", content: inner.length ? inner : [{ type: "paragraph" }] };
    }
    case "list":
      return {
        type: block.ordered ? "orderedList" : "bulletList",
        content: block.items.map((item) => ({ type: "listItem", content: [withContent("paragraph", inlineToJson(item, []))] })),
      };
    case "codeBlock":
      return withContent("codeBlock", block.text ? [{ type: "text", text: block.text }] : [], { language: block.lang });
  }
}

/** Chat text as an editor document (JSON for the chat extension set). Empty text is one empty paragraph. */
export function chatTextToDoc(text: string): JSONContent {
  const blocks = parseMessageText(text);
  return blocks.length ? { type: "doc", content: blocks.map(blockToJson) } : EMPTY_DOC;
}

/** Plain text as inline editor content: each line break is a hard break, nothing is parsed. */
export function plainToInline(text: string): JSONContent[] {
  const out: JSONContent[] = [];
  text.replace(/\r\n?/g, "\n").split("\n").forEach((line, i) => {
    if (i > 0) out.push({ type: "hardBreak" });
    if (line) out.push({ type: "text", text: line });
  });
  return out;
}

// ---------------------------------------------------------------- document to text

interface Seg {
  br: boolean;
  text: string;
  /** "bold", "italic", "underline", "strike", "code" or "link:<href>". */
  marks: string[];
}

interface Part {
  text: string;
  /** Written instead of `text` when an underline would touch a letter or digit. */
  fallback?: string;
}

const isWord = (c: string | undefined): boolean => c !== undefined && /[\p{L}\p{N}]/u.test(c);
const isSpace = (c: string | undefined): boolean => c !== undefined && /\s/.test(c);
const isAsciiPunct = (c: string): boolean => /[!-/:-@[-`{-~]/.test(c);
const markRank = (key: string): number => rank(key.startsWith("link:") ? "link" : key);

function toSegs(content: JSONContent[]): Seg[] {
  const segs: Seg[] = [];
  const push = (seg: Seg): void => {
    const last = segs[segs.length - 1];
    if (!seg.br && last && !last.br && last.marks.join("|") === seg.marks.join("|")) last.text += seg.text;
    else segs.push(seg);
  };
  for (const node of content) {
    const marks = (node.marks ?? [])
      .map((m) => (m.type === "link" ? `link:${String(m.attrs?.href ?? "")}` : m.type))
      .sort((a, b) => markRank(a) - markRank(b));
    if (node.type === "hardBreak") push({ br: true, text: "", marks });
    else if (node.type === "text" && node.text) {
      node.text.split("\n").forEach((part, i) => {
        if (i > 0) push({ br: true, text: "", marks });
        if (part) push({ br: false, text: part, marks });
      });
    }
  }
  return segs;
}

const URL_AT = /(?<![\p{L}\p{N}])https?:\/\/[^\s<>]+/giu;

function escapePart(p: string): string {
  let out = "";
  for (let i = 0; i < p.length; i++) {
    const c = p[i] as string;
    const prev = p[i - 1];
    const next = p[i + 1];
    if (c === "\\") out += next === undefined || isAsciiPunct(next) ? "\\\\" : c;
    else if (c === "`" || c === "[" || c === "]") out += `\\${c}`;
    else if (c === "*") out += isSpace(prev) && isSpace(next) ? c : "\\*";
    else if (c === "_") out += isWord(prev) && isWord(next) ? c : "\\_";
    else if (c === "~") out += prev === "~" || next === "~" || prev === undefined || next === undefined ? "\\~" : c;
    else out += c;
  }
  return out;
}

/** Escapes what could be read as formatting; web addresses are left as they are so they stay one link. */
function escapeText(text: string): string {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(URL_AT)) {
    const at = m.index ?? 0;
    out += escapePart(text.slice(last, at)) + m[0];
    last = at + m[0].length;
  }
  return out + escapePart(text.slice(last));
}

function codeSpan(text: string): string {
  if (!text) return "";
  const runs = new Set((text.match(/`+/g) ?? []).map((r) => r.length));
  let n = 1;
  while (runs.has(n)) n++;
  const tick = "`".repeat(n);
  const pad = text.startsWith("`") || text.endsWith("`") || (text.startsWith(" ") && text.endsWith(" ") && text.trim() !== "");
  return pad ? `${tick} ${text} ${tick}` : `${tick}${text}${tick}`;
}

function isBareUrl(href: string): boolean {
  const blocks = parseMessageText(href);
  const only = blocks.length === 1 ? blocks[0] : undefined;
  const child = only?.type === "paragraph" && only.children.length === 1 ? only.children[0] : undefined;
  return child?.type === "link" && child.href === href;
}

function emphasis(marker: string, inner: string): Part {
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner) as RegExpExecArray;
  const core = m[2] as string;
  if (!core) return { text: inner };
  const full = `${m[1]}${marker}${core}${marker}${m[3]}`;
  return marker === "__" ? { text: full, fallback: inner } : { text: full };
}

const MARKERS: Record<string, string> = { bold: "**", italic: "*", underline: "__", strike: "~~" };

function wrap(mark: string, run: Seg[]): Part {
  if (mark.startsWith("link:")) {
    const href = mark.slice(5);
    const bare = run.every((s) => !s.br && s.marks.length === 0) && run.map((s) => s.text).join("") === href;
    if (bare && isBareUrl(href)) return { text: href };
    const inner = renderSegs(run);
    if (!inner || /[()[\]\s]/.test(href)) return { text: inner };
    return { text: `[${inner}](${href})` };
  }
  return emphasis(MARKERS[mark] as string, renderSegs(run));
}

function renderSegs(segs: Seg[]): string {
  const parts: Part[] = [];
  let i = 0;
  while (i < segs.length) {
    const seg = segs[i] as Seg;
    const outer = seg.marks.filter((m) => m !== "code");
    if (outer.length === 0) {
      if (seg.marks.includes("code")) {
        let j = i;
        let text = "";
        while (j < segs.length && (segs[j] as Seg).marks.length === 1 && (segs[j] as Seg).marks[0] === "code") {
          text += (segs[j] as Seg).br ? " " : (segs[j] as Seg).text;
          j++;
        }
        parts.push({ text: codeSpan(text) });
        i = j;
      } else {
        parts.push({ text: seg.br ? "\n" : escapeText(seg.text) });
        i++;
      }
      continue;
    }
    // The mark that covers the longest run from here goes outermost; ties go by MARK_ORDER.
    let best = outer[0] as string;
    let bestLen = 0;
    let bestRank = MARK_ORDER.length + 1;
    for (const m of outer) {
      let j = i;
      while (j < segs.length && (segs[j] as Seg).marks.includes(m)) j++;
      // A link whose text is its own address stays innermost, so it can be written as the bare address.
      const bareLink = m.startsWith("link:") && segs.slice(i, j).map((s) => s.text).join("") === m.slice(5);
      const mRank = bareLink ? MARK_ORDER.length : markRank(m);
      if (j - i > bestLen || (j - i === bestLen && mRank < bestRank)) {
        bestRank = mRank;
        best = m;
        bestLen = j - i;
      }
    }
    const run = segs.slice(i, i + bestLen).map((s) => ({ ...s, marks: s.marks.filter((m) => m !== best) }));
    parts.push(wrap(best, run));
    i += bestLen;
  }
  let out = "";
  parts.forEach((part, k) => {
    const next = parts[k + 1]?.text[0];
    const touches = part.fallback !== undefined && (isWord(out.slice(-1) || undefined) || isWord(next));
    out += touches ? (part.fallback as string) : part.text;
  });
  return out;
}

/** A line that would turn into a list, quote or fence when read back as a paragraph line gets a backslash. */
function fixLine(line: string): string {
  if (/^[-*] /.test(line)) return `\\${line}`;
  if (/^>( |$)/.test(line)) return `\\${line}`;
  return line.replace(/^(\d{1,9})\. /, "$1\\. ");
}

function paragraphText(content: JSONContent[] | undefined): string {
  const text = renderSegs(toSegs(content ?? []))
    .split("\n")
    .map((line) => fixLine(line.trimEnd()))
    .join("\n");
  return text.replace(/^\n+|\n+$/g, "");
}

function itemText(content: JSONContent[] | undefined): string {
  const flat = (content ?? []).flatMap((n) => n.content ?? []);
  const segs = toSegs(flat).map((s) => (s.br ? { ...s, br: false, text: " " } : s));
  return renderSegs(segs).trim();
}

interface Block {
  kind: "p" | "quote" | "ul" | "ol" | "code";
  text: string;
  /** A paragraph started with Shift+Enter: joined to the paragraph before it with one "\n", not a blank line. */
  soft?: boolean;
}

const FENCE_LINE = /^ {0,3}```[ \t]*$/;

function toBlocks(nodes: JSONContent[]): Block[] {
  const blocks: Block[] = [];
  // An empty paragraph between two paragraphs keeps the blank line between them.
  let gap = false;
  for (const node of nodes) {
    if (node.type === "paragraph") {
      const text = paragraphText(node.content);
      if (text.trim()) {
        blocks.push({ kind: "p", text, soft: node.attrs?.soft === true && !gap });
        gap = false;
      } else gap = true;
    } else if (node.type === "blockquote") {
      const inner = joinBlocks(toBlocks(node.content ?? []));
      if (inner) blocks.push({ kind: "quote", text: inner.split("\n").map((l) => (l === "" ? ">" : `> ${l}`)).join("\n") });
    } else if (node.type === "bulletList" || node.type === "orderedList") {
      const ordered = node.type === "orderedList";
      const lines = (node.content ?? []).map((li) => itemText(li.content)).filter(Boolean);
      if (lines.length) blocks.push({ kind: ordered ? "ol" : "ul", text: lines.map((l, i) => `${ordered ? `${i + 1}.` : "-"} ${l}`).join("\n") });
    } else if (node.type === "codeBlock") {
      const code = (node.content ?? []).map((n) => n.text ?? "").join("");
      if (!code) continue;
      const lang = String(node.attrs?.language ?? "");
      const body = code.split("\n").map((l) => (FENCE_LINE.test(l) ? `​${l}` : l)).join("\n");
      blocks.push({ kind: "code", text: `\`\`\`${/^[\w+#.-]*$/.test(lang) ? lang : ""}\n${body}\n\`\`\`` });
    }
  }
  return blocks;
}

function joinBlocks(blocks: Block[]): string {
  return blocks.reduce((out, block, i) => {
    if (i === 0) return block.text;
    const prev = blocks[i - 1] as Block;
    const blank = prev.kind === block.kind && block.kind !== "code" && !(block.kind === "p" && block.soft);
    return `${out}${blank ? "\n\n" : "\n"}${block.text}`;
  }, "");
}

/** The editor document (JSON) as chat text. Empty content is "". */
export function docToChatText(doc: JSONContent): string {
  return joinBlocks(toBlocks(doc.content ?? [])).trim();
}
