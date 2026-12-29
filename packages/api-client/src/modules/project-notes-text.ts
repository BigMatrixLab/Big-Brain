const PREVIEW_MAX = 160;

/** The first 160 characters of a Markdown text with its marks taken out. */
export function notePreview(markdown: string): string {
  const text = markdown
    .replace(/```[^\n]*\n?/g, " ")
    .replace(/!\[[^\]]*\]\(bb-file:[^)]*\)/g, " ")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>+\s?/gm, "")
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, "")
    .replace(/^\s*([-*+]|\d+[.)])\s+/gm, "")
    .replace(/^\s*\|?\s*:?-{2,}:?(\s*\|\s*:?-{2,}:?)*\s*\|?\s*$/gm, " ")
    .replace(/\|/g, " ")
    .replace(/(\*\*|__|~~|[*_`])/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > PREVIEW_MAX ? text.slice(0, PREVIEW_MAX) : text;
}
