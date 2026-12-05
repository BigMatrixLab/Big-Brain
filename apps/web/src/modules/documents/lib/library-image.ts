/** Browser-side shrinking of large photos before upload (document hub plan, Slice B). */

export const SHRINK_OVER_BYTES = 1024 * 1024;
export const SHRINK_MAX_SIDE = 2400;
export const SHRINK_QUALITY = 0.85;

/** JPG and PNG files over 1 MB are shrunk; everything else is sent as it is. */
export function needsShrink(file: { type: string; size: number }): boolean {
  return (file.type === "image/jpeg" || file.type === "image/png") && file.size > SHRINK_OVER_BYTES;
}

/**
 * Size after fitting the longest side to `maxSide`, keeping the ratio.
 * Smaller images keep their size: we never scale up.
 */
export function fitWithin(width: number, height: number, maxSide: number = SHRINK_MAX_SIDE): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide || longest <= 0) return { width, height };
  const scale = maxSide / longest;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The shrunk copy's file name: same base name, and ".jpg" because the copy is a JPEG. */
export function shrunkName(name: string): string {
  const dot = name.lastIndexOf(".");
  return `${dot > 0 ? name.slice(0, dot) : name}.jpg`;
}

/**
 * Returns a smaller JPEG copy (longest side 2400px, quality 0.85) when the file is a JPG or PNG
 * over 1 MB, otherwise the file itself. If the browser cannot decode the image, or the copy would
 * not be smaller, the original is kept.
 */
export async function shrinkImage(file: File): Promise<File> {
  if (!needsShrink(file) || typeof createImageBitmap !== "function" || typeof document === "undefined") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    // PNGs may be transparent; JPEG has no alpha, so paint white first.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", SHRINK_QUALITY));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], shrunkName(file.name), { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}
