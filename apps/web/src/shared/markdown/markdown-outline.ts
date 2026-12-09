/** Pure helpers that read the structure of a Markdown source without rendering it. */

export interface OutlineItem {
  level: number;
  text: string;
  id: string;
}

export interface OutlineEntry extends OutlineItem {
  /** 1-based line of the heading in the source. */
  line: number;
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const ATX = /^\s{0,3}(#{1,4})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;

/** Lines that sit outside fenced code blocks, with their 0-based index. */
export function linesOutsideFences(source: string): { line: string; index: number }[] {
  const out: { line: string; index: number }[] = [];
  let fence: { char: string; size: number } | null = null;
  source.split(/\r?\n/).forEach((line, index) => {
    const m = FENCE.exec(line);
    if (fence) {
      if (m && m[1]![0] === fence.char && m[1]!.length >= fence.size && /^\s{0,3}[`~]+\s*$/.test(line)) fence = null;
      return;
    }
    if (m) {
      fence = { char: m[1]![0]!, size: m[1]!.length };
      return;
    }
    out.push({ line, index });
  });
  return out;
}

/** Removes Markdown marks from one line of inline text. */
export function stripInlineMarks(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/(\*\*|__|~~)(.+?)\1/g, "$2")
    .replace(/(^|[^\w*])([*_])(?=\S)(.+?)\2(?![\w*])/g, "$1$3")
    .replace(/`+([^`]*)`+/g, "$1")
    .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

/** Turns heading text into an id. Unicode letters and digits stay; the rest becomes hyphens. */
export function slugify(text: string): string {
  const slug = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/[\s-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "section";
}

/** Headings h1 to h4 in document order, with line numbers and unique ids (-2, -3 suffixes). */
export function outlineEntries(source: string): OutlineEntry[] {
  const seen = new Map<string, number>();
  const entries: OutlineEntry[] = [];
  for (const { line, index } of linesOutsideFences(source)) {
    const m = ATX.exec(line);
    if (!m) continue;
    const text = stripInlineMarks(m[2] ?? "");
    const base = slugify(text);
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    entries.push({ level: m[1]!.length, text, id: count === 1 ? base : `${base}-${count}`, line: index + 1 });
  }
  return entries;
}

/** Headings h1 to h4 in document order. Ids equal the ids MarkdownView puts on headings. */
export function outline(source: string): OutlineItem[] {
  return outlineEntries(source).map(({ level, text, id }) => ({ level, text, id }));
}

/** The note title: the first `# Heading`, else the first non-empty line with marks stripped. */
export function titleFromMarkdown(source: string): string {
  const lines = linesOutsideFences(source).map((l) => l.line);
  const h1 = lines.map((l) => /^\s{0,3}#[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(l)).find(Boolean);
  let title = h1 ? stripInlineMarks(h1[1] ?? "") : "";
  if (!title) {
    for (const raw of source.split(/\r?\n/)) {
      const cleaned = stripInlineMarks(
        raw
          .replace(/^\s*(?:`{3,}|~{3,}).*$/, "")
          .replace(/^\s{0,3}#{1,6}[ \t]+/, "")
          .replace(/^\s*>+\s?/, "")
          .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "")
          .replace(/^\s*(?:[-*_]\s*){3,}$/, ""),
      );
      if (cleaned) {
        title = cleaned;
        break;
      }
    }
  }
  if (!title) return "Untitled note";
  return title.length > 120 ? title.slice(0, 120).trimEnd() : title;
}

/** A short plain-text preview for lists: marks stripped, lines joined, cut at `max` characters. */
export function previewOf(source: string, max = 160): string {
  const parts: string[] = [];
  for (const { line } of linesOutsideFences(source)) {
    const cleaned = stripInlineMarks(
      line
        .replace(/^\s{0,3}#{1,6}[ \t]+/, "")
        .replace(/^\s*>+\s?/, "")
        .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, "")
        .replace(/^\s*(?:[-*_]\s*){3,}$/, "")
        .replace(/^\s*\|?[\s:|-]+\|?\s*$/, "")
        .replace(/\|/g, " "),
    );
    if (cleaned) parts.push(cleaned);
  }
  const text = parts.join(" ");
  return text.length > max ? `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…` : text;
}
