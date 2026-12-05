export type FileKind = "pdf" | "image" | "other";

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);
const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp", "gif", "avif"]);

/**
 * What the viewer can show: PDFs and common raster images. Everything else, SVG and HEIC
 * included, is download only (SVG can run scripts; only Safari shows HEIC).
 * The content type decides when it is known and useful; otherwise the extension does.
 */
export function fileKind(name: string, contentType?: string | null): FileKind {
  const type = (contentType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (type === "application/pdf") return "pdf";
  if (IMAGE_TYPES.has(type)) return "image";
  // A known but different type (docx, svg, octet-stream) is not viewable; only an unknown type falls back to the name.
  if (type && type !== "application/octet-stream") return "other";
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot + 1).trim().toLowerCase() : "";
  if (ext === "pdf") return "pdf";
  return IMAGE_EXTENSIONS.has(ext) ? "image" : "other";
}

/** Adds `dl=1` to a signed server URL so the server sends it as an attachment. Object URLs (blob:, data:) from the mock build are returned as they are. */
export function withDownloadFlag(url: string): string {
  if (/^(blob|data):/i.test(url)) return url;
  if (/[?&]dl=1(&|$)/.test(url)) return url;
  const hash = url.indexOf("#");
  const base = hash >= 0 ? url.slice(0, hash) : url;
  const tail = hash >= 0 ? url.slice(hash) : "";
  return `${base}${base.includes("?") ? "&" : "?"}dl=1${tail}`;
}
