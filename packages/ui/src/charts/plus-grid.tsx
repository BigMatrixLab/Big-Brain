/**
 * A square grid behind a chart's plot with a "+" at every crossing.
 * One SVG pattern; the crossings start at (x, y) so lines can sit on the value ticks.
 * Looks: `.bb-plusgrid__line`, `.bb-plusgrid__plus`.
 */
export function PlusGrid({ id, x, y, width, height, size = 28 }: { id: string; x: number; y: number; width: number; height: number; size?: number }) {
  const s = Math.max(12, size);
  const h = s / 2;
  const arm = Math.min(4, s / 5);
  return (
    <g aria-hidden>
      <defs>
        <pattern id={id} width={s} height={s} patternUnits="userSpaceOnUse" x={x - h} y={y - h}>
          <path className="bb-plusgrid__line" d={`M0 ${h}H${s}M${h} 0V${s}`} />
          <path className="bb-plusgrid__plus" d={`M${h - arm} ${h}H${h + arm}M${h} ${h - arm}V${h + arm}`} />
        </pattern>
      </defs>
      <rect x={x} y={y} width={Math.max(0, width)} height={Math.max(0, height)} fill={`url(#${id})`} />
    </g>
  );
}