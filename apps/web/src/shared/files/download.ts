/**
 * Saves a file to the person's device: no new tab, no inline view, no print dialog.
 *
 * Same-origin and `blob:` links save under `fileName` through `<a download>`. Signed file links
 * are on the API's origin, where browsers ignore `download`; ask the API for them with
 * `{ download: true }` so the link answers `Content-Disposition: attachment` with the file's name.
 */
export function downloadUrl(url: string, fileName: string): void {
  const link = document.createElement("a");
  link.href = url;
  link.download = safeFileName(fileName);
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

/** Saves bytes built or fetched in the browser under `fileName`, then frees the object URL. */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  downloadUrl(url, fileName);
  revokeLater(url);
}

/** Frees an object URL once the browser has started saving it. Other URLs are left alone. */
export function revokeLater(url: string, afterMs = 60_000): void {
  if (url.startsWith("blob:")) window.setTimeout(() => URL.revokeObjectURL(url), afterMs);
}

/** A name every operating system accepts: no path separators or control characters, never empty. */
export function safeFileName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").trim();
  return cleaned || "download";
}
