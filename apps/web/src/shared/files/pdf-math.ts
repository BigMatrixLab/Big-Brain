/** Pure helpers for the PDF viewer: page and zoom arithmetic. Zoom is a multiplier of the fit-width size. */

export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3;
export const ZOOM_STEP = 0.25;
export const FIT_ZOOM = 1;

export function clampPage(page: number, pageCount: number): number {
  if (!Number.isFinite(page) || pageCount < 1) return 1;
  return Math.min(Math.max(Math.round(page), 1), pageCount);
}

export function clampZoom(zoom: number): number {
  return Math.min(Math.max(Math.round(zoom * 100) / 100, MIN_ZOOM), MAX_ZOOM);
}

export function stepZoom(zoom: number, direction: 1 | -1): number {
  return clampZoom(zoom + direction * ZOOM_STEP);
}

/** Width in CSS pixels for one page: the scroll area minus its padding, times the zoom. */
export function pageWidthFor(containerWidth: number, padding: number, zoom: number): number {
  return Math.max(Math.floor((containerWidth - padding * 2) * zoom), 120);
}

/** Zoom as the percentage shown to people, for example 125. */
export function zoomPercent(zoom: number): number {
  return Math.round(zoom * 100);
}

/**
 * The page in view: the last page whose top is at or above a third of the way down the scroll area.
 * `tops` are the page tops relative to the scroll content, in page order.
 */
export function currentPageAt(tops: readonly number[], scrollTop: number, viewportHeight: number): number {
  const line = scrollTop + viewportHeight / 3;
  let current = 1;
  for (let i = 0; i < tops.length; i++) {
    if ((tops[i] ?? 0) <= line) current = i + 1;
    else break;
  }
  return current;
}
