/** Pure scale and tick helpers for the hand-written SVG charts. */

/** Smallest "nice" step (1, 2, 2.5 or 5 times a power of ten) that is at least `raw`. */
export function niceStep(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(raw));
  for (const factor of [1, 2, 2.5, 5, 10]) {
    const step = factor * power;
    if (step >= raw - power * 1e-9) return step;
  }
  return 10 * power;
}

/**
 * Axis ticks that always include zero (money axes start at zero) and cover
 * the data with about `count` intervals: niceTicks(0, 290) -> [0, 100, 200, 300].
 */
export function niceTicks(min: number, max: number, count = 3): number[] {
  const lo = Math.min(0, min);
  const hi = Math.max(0, max);
  if (lo === hi) return [0, 1];
  const step = niceStep((hi - lo) / Math.max(1, count));
  const first = Math.floor(lo / step) * step;
  const last = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let value = first; value <= last + step / 2; value += step) ticks.push(Math.round(value / step) * step);
  return ticks.map((t) => (Object.is(t, -0) ? 0 : t));
}

/** Maps a domain onto a range linearly. A zero-width domain maps everything to the range start. */
export function linearScale(domain: readonly [number, number], range: readonly [number, number]): (value: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const span = d1 - d0;
  if (span === 0) return () => r0;
  return (value) => r0 + ((value - d0) / span) * (r1 - r0);
}

/** X positions for `count` evenly spaced points between `start` and `end`, inset by `pad`. One point sits in the middle. */
export function pointPositions(count: number, start: number, end: number, pad = 20): number[] {
  if (count <= 0) return [];
  if (count === 1) return [(start + end) / 2];
  const step = (end - start - pad * 2) / (count - 1);
  return Array.from({ length: count }, (_, i) => start + pad + i * step);
}

export interface Band {
  /** Left edge of the band. */
  start: number;
  /** Band width. */
  width: number;
  /** Centre of the band. */
  center: number;
}

/** Splits [start, end] into `count` equal bands, for bar categories. */
export function bands(count: number, start: number, end: number): Band[] {
  if (count <= 0) return [];
  const width = (end - start) / count;
  return Array.from({ length: count }, (_, i) => ({ start: start + i * width, width, center: start + i * width + width / 2 }));
}

/** Shows every n-th label so labels about `labelWidth` wide do not collide in `available` pixels. */
export function labelInterval(count: number, available: number, labelWidth: number): number {
  if (count <= 1 || available <= 0) return 1;
  return Math.max(1, Math.ceil((count * labelWidth) / available));
}

/** Cuts a label to fit about `maxChars` characters, adding an ellipsis. */
export function fitLabel(label: string, maxChars: number): string {
  if (maxChars <= 1) return label.slice(0, 1);
  return label.length <= maxChars ? label : `${label.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

/** Splits values into runs without gaps, so a line breaks where data is missing. */
export function segments<T>(points: readonly (T | null)[]): T[][] {
  const runs: T[][] = [];
  let current: T[] = [];
  for (const point of points) {
    if (point === null) {
      if (current.length) runs.push(current);
      current = [];
    } else current.push(point);
  }
  if (current.length) runs.push(current);
  return runs;
}
