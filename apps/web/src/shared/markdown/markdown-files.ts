/** Largest note file that can be imported, in bytes (1 MB). */
export const NOTE_FILE_MAX_BYTES = 1024 * 1024;

const EXTENSIONS = [".md", ".markdown", ".txt"];
const TYPES = ["text/markdown", "text/x-markdown", "text/plain"];

/** True for a Markdown or plain text file within the size limit. */
export function isMarkdownFile(file: { name: string; type: string; size: number }): boolean {
  if (file.size > NOTE_FILE_MAX_BYTES) return false;
  const name = file.name.toLowerCase();
  return EXTENSIONS.some((ext) => name.endsWith(ext)) || TYPES.includes(file.type.toLowerCase());
}
