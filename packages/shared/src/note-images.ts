/*
 * Pictures inside a project note. The note is Markdown, and a stored picture is written as ![name](bb-file:fil_...):
 * a file id, never a link, because file links are signed and live five minutes (decision 0024).
 */

export const NOTE_IMAGE_SCHEME = "bb-file:";
/** Pictures a note may hold: what every browser shows and the preview can open. No SVG (it can carry script). */
export const NOTE_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
export const NOTE_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

const FILE_ID = "fil_[A-Za-z0-9_]{1,64}";
const SRC = new RegExp(`^${NOTE_IMAGE_SCHEME}(${FILE_ID})$`);

/** The file id in a "bb-file:" address, or null for any other address. */
export function noteImageFileId(src: string): string | null {
  return SRC.exec(src.trim())?.[1] ?? null;
}

/** The Markdown address of a stored picture. */
export function noteImageSrc(fileId: string): string {
  return `${NOTE_IMAGE_SCHEME}${fileId}`;
}

/** Every stored picture named in a note's Markdown, once each. */
export function noteImageIds(markdown: string): string[] {
  if (!markdown.includes(NOTE_IMAGE_SCHEME)) return [];
  return [...new Set([...markdown.matchAll(new RegExp(`${NOTE_IMAGE_SCHEME}(${FILE_ID})`, "g"))].map((m) => m[1]!))];
}

/** A picture's description from its file name: no extension, and none of the signs that end a Markdown image. */
export function noteImageAlt(fileName: string): string {
  return fileName.replace(/\.[A-Za-z0-9]{1,8}$/, "").replace(/[[\]()\\<>\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "Image";
}
