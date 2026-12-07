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

/**
 * SVG path through the points as a smooth curve (monotone cubic, Fritsch-Carlson):
 * it passes through every point and never overshoots, so a peak is never drawn higher than its value.
 */
export function smoothPath(points: readonly { x: number; y: number }[]): string {
  const n = points.length;
  const f = (v: number) => Math.round(v * 100) / 100;
  const first = points[0];
  if (!first) return "";
  if (n === 1) return `M${f(first.x)},${f(first.y)}`;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const a = points[i] as { x: number; y: number };
    const b = points[i + 1] as { x: number; y: number };
    dx[i] = b.x - a.x || 1;
    slope[i] = (b.y - a.y) / (dx[i] as number);
  }
  const tangent: number[] = new Array(n).fill(0);
  tangent[0] = slope[0] ?? 0;
  tangent[n - 1] = slope[n - 2] ?? 0;
  for (let i = 1; i < n - 1; i++) {
    const m0 = slope[i - 1] as number;
    const m1 = slope[i] as number;
    const h0 = dx[i - 1] as number;
    const h1 = dx[i] as number;
    // Flat at a peak or a valley; otherwise a weighted harmonic mean of the two slopes.
    tangent[i] = m0 * m1 <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / m0 + (h1 + 2 * h0) / m1);
  }
  let d = `M${f(first.x)},${f(first.y)}`;
  for (let i = 0; i < n - 1; i++) {
    const a = points[i] as { x: number; y: number };
    const b = points[i + 1] as { x: number; y: number };
    const h = (dx[i] as number) / 3;
    d += ` C${f(a.x + h)},${f(a.y + (tangent[i] as number) * h)} ${f(b.x - h)},${f(b.y - (tangent[i + 1] as number) * h)} ${f(b.x)},${f(b.y)}`;
  }
  return d;
}
