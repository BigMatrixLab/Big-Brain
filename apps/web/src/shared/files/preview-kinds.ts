/** Largest file shown in a preview. Bigger files fall back to Open or Download. */
export const PREVIEW_LIMIT = 25 * 1024 * 1024;

export type PreviewKind = "image" | "pdf";

/** PNG, JPEG, GIF and WebP are images. SVG and HEIC are not (SVG can carry script; HEIC does not render everywhere). */
const IMAGE_TYPES = /^image\/(png|jpe?g|gif|webp)$/i;
const IMAGE_NAMES = /\.(png|jpe?g|gif|webp)$/i;

/** What the preview can show for a file, from its MIME type with the file name as a fallback. Null: download only. */
export function previewKind(mimeType: string, name: string): PreviewKind | null {
  const type = mimeType.trim().toLowerCase();
  if (type === "application/pdf") return "pdf";
  if (IMAGE_TYPES.test(type)) return "image";
  // Some browsers send an empty or generic type; trust the extension only then.
  if (type === "" || type === "application/octet-stream") {
    if (/\.pdf$/i.test(name)) return "pdf";
    if (IMAGE_NAMES.test(name)) return "image";
  }
  return null;
}

/** True when the kind can be shown and the file is within the preview limit. */
export function canPreview(kind: PreviewKind | null, sizeBytes: number): kind is PreviewKind {
  return kind !== null && sizeBytes <= PREVIEW_LIMIT;
}
