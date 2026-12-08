/** How a meeting grid fits its stage: columns, rows and the tile size in px. */
export interface GridFit {
  cols: number;
  rows: number;
  width: number;
  height: number;
}

/**
 * The layout that gives every tile the most room. Tries every column count from 1 to `count`, sizes 16:9 tiles to
 * fit both the width and the height of the stage, and keeps the largest. Two people on a tall, narrow stage stack;
 * on a wide one they sit side by side. Pure, so it is tested (voice-lib.test.ts).
 */
export function fitGrid(count: number, width: number, height: number, gap = 8, ratio = 16 / 9): GridFit {
  const n = Math.max(1, count);
  let best: GridFit = { cols: 1, rows: n, width: 0, height: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const byWidth = (width - (cols - 1) * gap) / cols;
    const byHeight = ((height - (rows - 1) * gap) / rows) * ratio;
    const w = Math.max(0, Math.min(byWidth, byHeight));
    if (w > best.width) best = { cols, rows, width: Math.floor(w), height: Math.floor(w / ratio) };
  }
  return best;
}
