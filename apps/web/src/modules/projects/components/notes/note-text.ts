/**
 * The first `# Heading` of a note repeats its title when the note was pasted from a Markdown file. The reader
 * already shows the title, so it drops that one heading from the rendered text (the stored text is untouched).
 * Returns the text to render and how many characters were removed from the start.
 */
export function withoutLeadingTitle(body: string, title: string): string {
  const match = /^(\s*)#[ \t]+(.+?)[ \t]*#*[ \t]*(\r?\n|$)/.exec(body);
  if (!match) return body;
  const same = match[2]!.trim().toLowerCase() === title.trim().toLowerCase();
  return same ? body.slice(match[0].length).replace(/^(\r?\n)+/, "") : body;
}

/** A list preview starts with the title when the note began with that heading: say it once. */
export function previewWithoutTitle(preview: string, title: string): string {
  const t = title.trim();
  if (t && preview.toLowerCase().startsWith(t.toLowerCase())) return preview.slice(t.length).replace(/^[\s:,.\-]+/, "");
  return preview;
}
