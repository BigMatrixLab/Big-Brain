/** Pure Markdown edits for a plain text box: what the formatting toolbar and shortcuts do. No DOM, so they are easy to test. */

export interface Edit {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

export type MarkdownAction = "heading" | "bold" | "italic" | "code" | "codeblock" | "quote" | "bullets" | "numbers" | "link";

const asterisks = (text: string, fromEnd: boolean): number => {
  let n = 0;
  while (n < text.length && text[fromEnd ? text.length - 1 - n : n] === "*") n++;
  return n;
};

/** Wraps the selection in a marker pair, or takes the pair off when it is already there. An empty selection leaves the caret between the pair. */
export function wrap(value: string, start: number, end: number, marker: string): Edit {
  const m = marker.length;
  const before = value.slice(0, start);
  const selected = value.slice(start, end);
  const after = value.slice(end);
  // "*" is also half of "**", so it only counts as italic when an odd run of asterisks sits on each side.
  const around = before.endsWith(marker) && after.startsWith(marker) && (marker !== "*" || (asterisks(before, true) % 2 === 1 && asterisks(after, false) % 2 === 1));
  if (around) {
    return { value: before.slice(0, before.length - m) + selected + after.slice(m), selectionStart: start - m, selectionEnd: end - m };
  }
  return { value: before + marker + selected + marker + after, selectionStart: start + m, selectionEnd: start + m + selected.length };
}

/** Adds the prefix to every line the selection touches, or removes it when every non-empty line already has it. */
export function prefixLines(value: string, start: number, end: number, prefix: string): Edit {
  const lineStart = value.lastIndexOf("\n", start - 1) + 1;
  const nl = value.indexOf("\n", end);
  const lineEnd = nl === -1 ? value.length : nl;
  const lines = value.slice(lineStart, lineEnd).split("\n");
  const content = lines.filter((l) => l.length > 0);
  const allHave = content.length > 0 && content.every((l) => l.startsWith(prefix));
  const block = lines
    .map((line) => {
      if (allHave) return line.startsWith(prefix) ? line.slice(prefix.length) : line;
      if (line.length === 0 && lines.length > 1) return line;
      return line.startsWith(prefix) ? line : prefix + line;
    })
    .join("\n");
  return { value: value.slice(0, lineStart) + block + value.slice(lineEnd), selectionStart: lineStart, selectionEnd: lineStart + block.length };
}

/** [text](url) with "url" selected so typing replaces it. A selected web address becomes the link target instead. */
export function link(value: string, start: number, end: number): Edit {
  const selected = value.slice(start, end);
  const before = value.slice(0, start);
  const after = value.slice(end);
  if (selected.length === 0) return { value: `${before}[](url)${after}`, selectionStart: start + 1, selectionEnd: start + 1 };
  if (/^https?:\/\/\S+$/i.test(selected.trim())) return { value: `${before}[](${selected.trim()})${after}`, selectionStart: start + 1, selectionEnd: start + 1 };
  const urlStart = start + selected.length + 3;
  return { value: `${before}[${selected}](url)${after}`, selectionStart: urlStart, selectionEnd: urlStart + 3 };
}

/** Fences the selected lines as a code block, or puts an empty one at the caret. */
export function codeBlock(value: string, start: number, end: number): Edit {
  const before = value.slice(0, start);
  const selected = value.slice(start, end);
  const after = value.slice(end);
  const lead = before.length === 0 || before.endsWith("\n") ? "" : "\n";
  const trail = after.length === 0 || after.startsWith("\n") ? "" : "\n";
  const open = `${before}${lead}\`\`\`\n`;
  return {
    value: `${open}${selected}\n\`\`\`${trail}${after}`,
    selectionStart: open.length,
    selectionEnd: open.length + selected.length,
  };
}

export function applyMarkdown(action: MarkdownAction, value: string, start: number, end: number): Edit {
  switch (action) {
    case "heading":
      return prefixLines(value, start, end, "## ");
    case "bold":
      return wrap(value, start, end, "**");
    case "italic":
      return wrap(value, start, end, "*");
    case "code":
      return wrap(value, start, end, "`");
    case "codeblock":
      return codeBlock(value, start, end);
    case "quote":
      return prefixLines(value, start, end, "> ");
    case "bullets":
      return prefixLines(value, start, end, "- ");
    case "numbers":
      return prefixLines(value, start, end, "1. ");
    case "link":
      return link(value, start, end);
  }
}
