/** The square of the source image a profile photo is cut from. All numbers are source pixels. */
export interface CropRect {
  sx: number;
  sy: number;
  size: number;
}

export interface CropView {
  /** 1 shows the largest square the photo allows; higher zooms in. */
  zoom: number;
  /** Centre of the square, in source pixels. */
  cx: number;
  cy: number;
}

export const MAX_ZOOM = 4;
export const AVATAR_PX = 512;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** The square to cut for a view, kept inside the photo. */
export function cropRect(width: number, height: number, view: CropView): CropRect {
  const size = Math.min(width, height) / clamp(view.zoom, 1, MAX_ZOOM);
  return { size, sx: clamp(view.cx - size / 2, 0, width - size), sy: clamp(view.cy - size / 2, 0, height - size) };
}

/** The first view: the whole short side, centred. */
export function startView(width: number, height: number): CropView {
  return { zoom: 1, cx: width / 2, cy: height / 2 };
}

/** Moves the view by a drag of `dx`, `dy` preview pixels (the photo follows the finger), staying inside the photo. */
export function dragView(width: number, height: number, view: CropView, dx: number, dy: number, previewPx: number): CropView {
  const rect = cropRect(width, height, view);
  const perPixel = rect.size / previewPx;
  const next = cropRect(width, height, { zoom: view.zoom, cx: rect.sx + rect.size / 2 - dx * perPixel, cy: rect.sy + rect.size / 2 - dy * perPixel });
  return { zoom: view.zoom, cx: next.sx + next.size / 2, cy: next.sy + next.size / 2 };
}

/** Zooms about the current centre, keeping the square inside the photo. */
export function zoomView(width: number, height: number, view: CropView, zoom: number): CropView {
  const rect = cropRect(width, height, { ...view, zoom });
  return { zoom: clamp(zoom, 1, MAX_ZOOM), cx: rect.sx + rect.size / 2, cy: rect.sy + rect.size / 2 };
}
