/*
 * Response headers for a signed file download. The API and the web app share one origin
 * in production, so an uploaded HTML or SVG file must never be shown inline (stored XSS).
 * Only PDFs and common raster images are sent inline; everything else is an attachment.
 */

const RASTER_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]);
const INLINE_TYPES = new Set(["application/pdf", ...RASTER_TYPES]);
/** `type/subtype` made of RFC 7230 token characters only, so a stored type can never break a header. */
const MEDIA_TYPE = /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+$/;

/** The content type without parameters, lower case ("Image/PNG; x=y" becomes "image/png"). */
function baseType(contentType: string): string {
  return (contentType.split(";")[0] ?? "").trim().toLowerCase();
}

export function isInlineType(contentType: string): boolean {
  return INLINE_TYPES.has(baseType(contentType));
}

/** True for the raster photo types a profile photo may be served as. */
export function isRasterType(contentType: string): boolean {
  return RASTER_TYPES.has(baseType(contentType));
}

/** The stored type reduced to a clean `type/subtype`, or octet-stream when it is malformed. Parameters are dropped. */
export function safeContentType(contentType: string): string {
  const base = baseType(contentType);
  return MEDIA_TYPE.test(base) ? base : "application/octet-stream";
}

/** `filename="<ascii fallback>"; filename*=UTF-8''<encoded>`. Quotes, backslashes and control characters are removed. */
export function contentDispositionFilename(name: string): string {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[\u0000-\u001f\u007f"\\]/g, "").trim() || "file";
  const ascii = clean.replace(/[^\x20-\x7e]/g, "_").replace(/%/g, "_");
  const encoded = encodeURIComponent(clean).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
  return `filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** Headers for `GET /v1/files/:id/blob`. `download` is the `dl=1` query flag. */
export function blobHeaders(file: { contentType: string; filename: string }, download: boolean): Record<string, string> {
  const disposition = download || !isInlineType(file.contentType) ? "attachment" : "inline";
  return {
    "content-type": safeContentType(file.contentType),
    "content-disposition": `${disposition}; ${contentDispositionFilename(file.filename)}`,
    "x-content-type-options": "nosniff",
    "cache-control": "private, max-age=300",
  };
}

/** Headers for `GET /v1/people/:id/avatar`. Callers serve only raster types (`isRasterType`). */
export function avatarHeaders(contentType: string): Record<string, string> {
  return {
    "content-type": baseType(contentType),
    "content-disposition": "inline",
    "x-content-type-options": "nosniff",
    "cache-control": "private, max-age=86400",
  };
}
