/** Pure text edits behind the composer formatting shortcuts and toolbar. No DOM, so they are easy to test. */

export interface FormatResult {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

export type WrapKind = "bold" | "italic" | "underline" | "strike" | "code";

export const WRAP_MARKERS: Record<WrapKind, string> = {
  bold: "**",
  italic: "*",
  underline: "__",
  strike: "~~",
  code: "`",
};

export const LINE_PREFIXES = { quote: "> ", list: "- " } as const;
export type LinePrefixKind = keyof typeof LINE_PREFIXES;

export const LINK_URL_PLACEHOLDER = "url";

const URL_ONLY = /^https?:\/\/\S+$/i;

/** Count of consecutive `char` ending at the end of `text`. */
function trailingRun(text: string, char: string): number {
  let n = 0;
  while (n < text.length && text[text.length - 1 - n] === char) n++;
  return n;
}

function leadingRun(text: string, char: string): number {
  let n = 0;
  while (n < text.length && text[n] === char) n++;
  return n;
}

/**
 * For "*" the marker may be part of "**" (bold). It counts as italic only when the run of
 * asterisks on that side is odd.
 */
function markerAround(before: string, after: string, marker: string): boolean {
  if (!before.endsWith(marker) || !after.startsWith(marker)) return false;
  if (marker !== "*") return true;
  return trailingRun(before, "*") % 2 === 1 && leadingRun(after, "*") % 2 === 1;
}

function markerInside(selected: string, marker: string): boolean {
  if (selected.length < marker.length * 2) return false;
  if (!selected.startsWith(marker) || !selected.endsWith(marker)) return false;
  if (marker !== "*") return true;
  return leadingRun(selected, "*") % 2 === 1 && trailingRun(selected, "*") % 2 === 1;
}

/**
 * Wraps the selection in a marker pair, or removes the pair when the selection is already
 * wrapped (markers just outside it, or the first and last characters of it).
 * An empty selection inserts the pair with the caret between.
 */
export function wrapSelection(value: string, start: number, end: number, marker: string): FormatResult {
  const m = marker.length;
  const before = value.slice(0, start);
  const selected = value.slice(start, end);
  const after = value.slice(end);

  if (selected.length > 0 && markerAround(before, after, marker)) {
    return {
      value: before.slice(0, before.length - m) + selected + after.slice(m),
      selectionStart: start - m,
      selectionEnd: end - m,
    };
  }
  if (selected.length > 0 && markerInside(selected, marker)) {
    const inner = selected.slice(m, selected.length - m);
    return { value: before + inner + after, selectionStart: start, selectionEnd: start + inner.length };
  }
  if (selected.length === 0 && markerAround(before, after, marker)) {
    // Caret sits inside an empty pair: pressing again removes it.
    return {
      value: before.slice(0, before.length - m) + after.slice(m),
      selectionStart: start - m,
      selectionEnd: start - m,
    };
  }
  return {
    value: before + marker + selected + marker + after,
    selectionStart: start + m,
    selectionEnd: start + m + selected.length,
  };
}

/**
 * Turns the selection into [selection](url) with the url part selected, so typing replaces it.
 * An empty selection, or a selected URL, gives [](url) with the caret between the brackets.
 */
export function makeLink(value: string, start: number, end: number): FormatResult {
  const selected = value.slice(start, end);
  const before = value.slice(0, start);
  const after = value.slice(end);
  if (selected.length === 0) {
    return {
      value: `${before}[](${LINK_URL_PLACEHOLDER})${after}`,
      selectionStart: start + 1,
      selectionEnd: start + 1,
    };
  }
  if (URL_ONLY.test(selected.trim())) {
    return { value: `${before}[](${selected})${after}`, selectionStart: start + 1, selectionEnd: start + 1 };
  }
  const urlStart = start + selected.length + 3;
  return {
    value: `${before}[${selected}](${LINK_URL_PLACEHOLDER})${after}`,
    selectionStart: urlStart,
    selectionEnd: urlStart + LINK_URL_PLACEHOLDER.length,
  };
}

/**
 * Adds `prefix` to every line the selection touches, or removes it when every non-empty
 * line already has it. The result selects the changed lines.
 */
export function prefixLines(value: string, start: number, end: number, prefix: string): FormatResult {
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  const nl = value.indexOf("\n", end);
  const lineEnd = nl === -1 ? value.length : nl;
  const lines = value.slice(lineStart, lineEnd).split("\n");
  const content = lines.filter((l) => l.length > 0);
  const allHave = content.length > 0 && content.every((l) => l.startsWith(prefix));
  const changed = lines.map((line) => {
    if (allHave) return line.startsWith(prefix) ? line.slice(prefix.length) : line;
    if (line.length === 0 && lines.length > 1) return line;
    return line.startsWith(prefix) ? line : prefix + line;
  });
  const block = changed.join("\n");
  return {
    value: value.slice(0, lineStart) + block + value.slice(lineEnd),
    selectionStart: lineStart,
    selectionEnd: lineStart + block.length,
  };
}

/** True when the paste is exactly one http(s) URL and some text is selected (Discord turns it into a link). */
export function shouldPasteAsLink(clipboardText: string, selection: { start: number; end: number }): boolean {
  return selection.end > selection.start && URL_ONLY.test(clipboardText.trim());
}

/** Replaces the selection with [selection](url), caret after the closing bracket. */
export function pasteAsLink(value: string, start: number, end: number, url: string): FormatResult {
  const text = value.slice(start, end);
  const link = `[${text}](${url.trim()})`;
  const caret = start + link.length;
  return { value: value.slice(0, start) + link + value.slice(end), selectionStart: caret, selectionEnd: caret };
}

export type FormatAction = WrapKind | "link" | LinePrefixKind;

/** Runs one named action. The toolbar and the shortcuts both go through here. */
export function applyFormat(action: FormatAction, value: string, start: number, end: number): FormatResult {
  if (action === "link") return makeLink(value, start, end);
  if (action === "quote" || action === "list") return prefixLines(value, start, end, LINE_PREFIXES[action]);
  return wrapSelection(value, start, end, WRAP_MARKERS[action]);
}
