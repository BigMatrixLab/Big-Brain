import { NOTE_IMAGE_TYPES } from "@big-brain/shared";
import { formatFileSize } from "@big-brain/ui";

/** Pictures people may add to a card or a note: what every browser shows. */
export const IMAGE_ACCEPT = NOTE_IMAGE_TYPES.join(",");

/** Why a picture cannot be added, with what to do instead, or null when it can. */
export function imageProblem(file: Pick<File, "name" | "type" | "size">, maxBytes: number): string | null {
  if (!(NOTE_IMAGE_TYPES as readonly string[]).includes(file.type)) return `${file.name} was not added. Use a PNG, JPG, WebP or GIF image.`;
  if (file.size > maxBytes) return `${file.name} is ${formatFileSize(file.size)}. Choose an image up to ${formatFileSize(maxBytes)}.`;
  return null;
}

type Clip = Pick<DataTransfer, "files" | "getData">;

/** The pictures in a drop. */
export function droppedImages(data: Pick<DataTransfer, "files"> | null): File[] {
  return Array.from(data?.files ?? []).filter((f) => f.type.startsWith("image/"));
}

/** The pictures in a paste. Text copied from Word or Excel also carries a picture of itself: that is a text paste. */
export function pastedImages(data: Clip | null): File[] {
  const images = droppedImages(data);
  if (!data || images.length === 0) return [];
  return data.getData("text/plain").trim() && data.getData("text/html").trim() ? [] : images;
}
