/**
 * Discord-style message parser. Pure and dependency-free: returns a small tree,
 * never HTML. Mentions and emoji are left inside text nodes for the renderer.
 * Parsing is roughly linear: failed searches are remembered per call.
 */

export type MessageInline =
  | { type: "text"; text: string }
  | { type: "bold" | "italic" | "underline" | "strike"; children: MessageInline[] }
  | { type: "code"; text: string }
  | { type: "link"; href: string; children: MessageInline[]; auto: boolean }
  | { type: "lineBreak" };

export type MessageBlock =
  | { type: "paragraph"; children: MessageInline[] }
  | { type: "quote"; children: MessageBlock[] }
  | { type: "list"; ordered: boolean; items: MessageInline[][] }
  | { type: "codeBlock"; lang: string | null; text: string };

const MAX_DEPTH = 5;
const MAX_URL_LENGTH = 2048;

/** Only http, https and mailto links with no spaces or control characters. */
export function isSafeHref(href: string): boolean {
  if (href.length === 0 || href.length > MAX_URL_LENGTH) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000- \u007f-\u009f]/.test(href)) return false;
  return /^(?:https?:\/\/|mailto:)[^\s]/i.test(href);
}

// ---------------------------------------------------------------- inline

interface InlineState {
  /** Smallest start index from which a backtick run length is known to have no closer. */
  noTick: Map<number, number>;
  /** Same, for emphasis markers. */
  noClose: Map<string, number>;
}

function isSpace(c: string | undefined): boolean {
  return c === undefined || /\s/.test(c);
}

function isWordChar(c: string | undefined): boolean {
  return c !== undefined && /[\p{L}\p{N}]/u.test(c);
}

function isAsciiPunct(c: string): boolean {
  return /[!-/:-@[-`{-~]/.test(c);
}

function runLength(s: string, i: number, ch: string): number {
  let j = i;
  while (j < s.length && s[j] === ch) j++;
  return j - i;
}

/** Index of the next backtick run of exactly `run` backticks at or after `from`, or -1. */
function findTickClose(s: string, from: number, run: number, st: InlineState): number {
  const failed = st.noTick.get(run);
  if (failed !== undefined && from >= failed) return -1;
  let i = s.indexOf("`", from);
  while (i !== -1) {
    const len = runLength(s, i, "`");
    if (len === run) return i;
    i = s.indexOf("`", i + len);
  }
  if (failed === undefined || from < failed) st.noTick.set(run, from);
  return -1;
}

/** Position of the closing marker (start of its last `marker.length` chars), or -1. */
function findEmphasisClose(s: string, start: number, marker: string, st: InlineState): number {
  const failed = st.noClose.get(marker);
  if (failed !== undefined && start >= failed) return -1;
  const ch = marker[0] as string;
  const len = marker.length;
  const n = s.length;
  let i = start;
  while (i < n) {
    const c = s[i] as string;
    if (c === "\\") {
      i += 2;
    } else if (c === "`") {
      const run = runLength(s, i, "`");
      const close = findTickClose(s, i + run, run, st);
      i = close >= 0 ? close + run : i + run;
    } else if (c === ch) {
      const run = runLength(s, i, ch);
      const end = i + run;
      let pos = -1;
      if (len === 2 && run >= 2) pos = end - 2;
      else if (len === 1 && (run === 1 || run >= 3)) pos = end - 1;
      if (
        pos > start &&
        !isSpace(s[pos - 1]) &&
        (ch !== "_" || !isWordChar(s[end]))
      ) {
        return pos;
      }
      i = end;
    } else {
      i++;
    }
  }
  if (failed === undefined || start < failed) st.noClose.set(marker, start);
  return -1;
}

const EMPHASIS_TYPE: Record<string, "bold" | "italic" | "underline" | "strike"> = {
  "**": "bold",
  "*": "italic",
  "__": "underline",
  "_": "italic",
  "~~": "strike",
};

interface Parsed<T> {
  node: T;
  next: number;
}

function tryEmphasis(
  s: string,
  i: number,
  marker: string,
  depth: number,
  noLink: boolean,
  st: InlineState,
): Parsed<MessageInline> | null {
  const after = i + marker.length;
  if (isSpace(s[after])) return null;
  if (marker[0] === "_" && isWordChar(s[i - 1])) return null;
  const pos = findEmphasisClose(s, after, marker, st);
  if (pos < 0) return null;
  const type = EMPHASIS_TYPE[marker] as "bold" | "italic" | "underline" | "strike";
  const children = parseInline(s.slice(after, pos), depth + 1, noLink);
  return { node: { type, children }, next: pos + marker.length };
}

function tryLink(s: string, i: number, depth: number): Parsed<MessageInline> | null {
  let j = i + 1;
  while (j < s.length) {
    const c = s[j] as string;
    if (c === "\\") j += 2;
    else if (c === "[") return null;
    else if (c === "]") break;
    else j++;
  }
  if (j >= s.length || j === i + 1 || s[j + 1] !== "(") return null;
  const urlStart = j + 2;
  const limit = Math.min(s.length, urlStart + MAX_URL_LENGTH + 1);
  let k = urlStart;
  while (k < limit && s[k] !== ")" && s[k] !== "[" && !/\s/.test(s[k] as string)) k++;
  if (k >= limit || s[k] !== ")") return null;
  const href = s.slice(urlStart, k);
  if (!isSafeHref(href)) return null;
  const children = parseInline(s.slice(i + 1, j), depth + 1, true);
  return { node: { type: "link", href, children, auto: false }, next: k + 1 };
}

function tryAutoLink(s: string, i: number): Parsed<MessageInline> | null {
  const head = s.slice(i, i + 8).toLowerCase();
  const schemeLen = head.startsWith("https://") ? 8 : head.startsWith("http://") ? 7 : 0;
  if (schemeLen === 0) return null;
  let end = i + schemeLen;
  while (end < s.length && !/[\s<>]/.test(s[end] as string)) end++;
  while (end > i + schemeLen) {
    const c = s[end - 1] as string;
    if (".,;:!?'\"*~]".includes(c)) {
      end--;
    } else if (c === ")") {
      const url = s.slice(i, end);
      const opens = url.split("(").length - 1;
      const closes = url.split(")").length - 1;
      if (closes > opens) end--;
      else break;
    } else {
      break;
    }
  }
  if (end <= i + schemeLen) return null;
  const href = s.slice(i, end);
  if (!isSafeHref(href)) return null;
  return {
    node: { type: "link", href, children: [{ type: "text", text: href }], auto: true },
    next: end,
  };
}

function parseInline(s: string, depth: number, noLink: boolean): MessageInline[] {
  const out: MessageInline[] = [];
  let buf = "";
  const flush = (): void => {
    if (buf) out.push({ type: "text", text: buf });
    buf = "";
  };
  const lineBreak = (): void => {
    flush();
    out.push({ type: "lineBreak" });
  };
  if (depth > MAX_DEPTH) {
    s.split("\n").forEach((part, idx) => {
      if (idx > 0) lineBreak();
      buf += part;
    });
    flush();
    return out;
  }
  const st: InlineState = { noTick: new Map(), noClose: new Map() };
  const n = s.length;
  let i = 0;
  while (i < n) {
    const c = s[i] as string;
    if (c === "\n") {
      lineBreak();
      i++;
    } else if (c === "\\") {
      const nx = s[i + 1];
      if (nx !== undefined && isAsciiPunct(nx)) {
        buf += nx;
        i += 2;
      } else {
        buf += c;
        i++;
      }
    } else if (c === "`") {
      const run = runLength(s, i, "`");
      const close = findTickClose(s, i + run, run, st);
      if (close < 0) {
        buf += "`".repeat(run);
        i += run;
      } else {
        let text = s.slice(i + run, close);
        if (text.length > 1 && text.startsWith(" ") && text.endsWith(" ") && text.trim()) {
          text = text.slice(1, -1);
        }
        flush();
        out.push({ type: "code", text });
        i = close + run;
      }
    } else if (c === "[" && !noLink) {
      const r = tryLink(s, i, depth);
      if (r) {
        flush();
        out.push(r.node);
        i = r.next;
      } else {
        buf += c;
        i++;
      }
    } else if ((c === "h" || c === "H") && !noLink && !isWordChar(s[i - 1])) {
      const r = tryAutoLink(s, i);
      if (r) {
        flush();
        out.push(r.node);
        i = r.next;
      } else {
        buf += c;
        i++;
      }
    } else if (c === "*" || c === "_" || c === "~") {
      const run = runLength(s, i, c);
      const candidates = c === "~" ? (run >= 2 ? ["~~"] : []) : run >= 2 ? [c + c, c] : [c];
      let r: Parsed<MessageInline> | null = null;
      for (const marker of candidates) {
        r = tryEmphasis(s, i, marker, depth, noLink, st);
        if (r) break;
      }
      if (r) {
        flush();
        out.push(r.node);
        i = r.next;
      } else {
        buf += c;
        i++;
      }
    } else {
      buf += c;
      i++;
    }
  }
  flush();
  return out;
}

// ---------------------------------------------------------------- blocks

const FENCE_OPEN = /^ {0,3}```([\w+#.-]*)[ \t]*$/;
const FENCE_CLOSE = /^ {0,3}```[ \t]*$/;
const BULLET = /^[-*] +(\S.*)$/;
const ORDERED = /^\d{1,9}\. +(\S.*)$/;

function isQuoteLine(line: string): boolean {
  return line.startsWith("> ") || line === ">";
}

function parseBlocks(lines: string[], depth: number): MessageBlock[] {
  const blocks: MessageBlock[] = [];
  const n = lines.length;
  let fenceDead = false;
  const fenceOpens = (line: string): boolean => !fenceDead && FENCE_OPEN.test(line);
  const startsBlock = (line: string): boolean =>
    fenceOpens(line) ||
    (depth < MAX_DEPTH && isQuoteLine(line)) ||
    BULLET.test(line) ||
    ORDERED.test(line);

  let i = 0;
  while (i < n) {
    const line = lines[i] as string;
    if (line.trim() === "") {
      i++;
      continue;
    }
    const fence = fenceOpens(line) ? FENCE_OPEN.exec(line) : null;
    if (fence) {
      let close = -1;
      for (let j = i + 1; j < n; j++) {
        if (FENCE_CLOSE.test(lines[j] as string)) {
          close = j;
          break;
        }
      }
      if (close >= 0) {
        const lang = fence[1] ? fence[1] : null;
        blocks.push({ type: "codeBlock", lang, text: lines.slice(i + 1, close).join("\n") });
        i = close + 1;
        continue;
      }
      fenceDead = true;
    }
    if (depth < MAX_DEPTH && isQuoteLine(line)) {
      const inner: string[] = [];
      while (i < n && isQuoteLine(lines[i] as string)) {
        inner.push((lines[i] as string).slice(2));
        i++;
      }
      blocks.push({ type: "quote", children: parseBlocks(inner, depth + 1) });
      continue;
    }
    const bullet = BULLET.exec(line);
    const ordered = bullet ? null : ORDERED.exec(line);
    if (bullet || ordered) {
      const isOrdered = ordered !== null;
      const re = isOrdered ? ORDERED : BULLET;
      const items: MessageInline[][] = [];
      while (i < n) {
        const m = re.exec(lines[i] as string);
        if (!m) break;
        items.push(parseInline((m[1] as string).trimEnd(), 0, false));
        i++;
      }
      blocks.push({ type: "list", ordered: isOrdered, items });
      continue;
    }
    const para: string[] = [line.trimEnd()];
    i++;
    while (i < n && (lines[i] as string).trim() !== "" && !startsBlock(lines[i] as string)) {
      para.push((lines[i] as string).trimEnd());
      i++;
    }
    blocks.push({ type: "paragraph", children: parseInline(para.join("\n"), 0, false) });
  }
  return blocks;
}

export function parseMessageText(text: string): MessageBlock[] {
  if (text.trim() === "") return [];
  return parseBlocks(text.replace(/\r\n?/g, "\n").split("\n"), 0);
}
