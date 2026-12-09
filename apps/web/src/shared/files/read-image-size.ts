const PREVIEWABLE_MIME = new Set(["image/png", "image/jpeg", "image/jpg", "image/pjpeg", "image/gif", "image/webp"]);
const PREVIEWABLE_EXT = /\.(png|jpe?g|gif|webp)$/i;

/** True for the raster formats every browser can show inline: PNG, JPEG, GIF, WebP. Never SVG or HEIC. */
export function isPreviewableImage(mimeType: string, name: string): boolean {
  const mime = mimeType.trim().toLowerCase();
  if (mime) {
    if (PREVIEWABLE_MIME.has(mime)) return true;
    // A generic type from the browser falls through to the extension; a specific other image type does not.
    if (mime !== "application/octet-stream") return false;
  }
  return PREVIEWABLE_EXT.test(name.trim());
}

type Size = { width: number; height: number };

function valid(width: number, height: number): Size | null {
  return Number.isInteger(width) && Number.isInteger(height) && width > 0 && height > 0 ? { width, height } : null;
}

function viaImageElement(file: File): Promise<Size | null> {
  return new Promise((resolve) => {
    let url = "";
    try {
      url = URL.createObjectURL(file);
    } catch {
      resolve(null);
      return;
    }
    const img = new Image();
    const done = (size: Size | null) => {
      img.onload = null;
      img.onerror = null;
      URL.revokeObjectURL(url);
      resolve(size);
    };
    img.onload = () => done(valid(img.naturalWidth, img.naturalHeight));
    img.onerror = () => done(null);
    img.src = url;
  });
}

/** Pixel size of an image file, or null for non-images and anything that fails. Never throws. */
export async function readImageSize(file: File): Promise<Size | null> {
  try {
    if (!isPreviewableImage(file.type, file.name)) return null;
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file);
        const size = valid(bitmap.width, bitmap.height);
        bitmap.close();
        if (size) return size;
      } catch {
        // fall back to an <img> below
      }
    }
    return await viaImageElement(file);
  } catch {
    return null;
  }
}
