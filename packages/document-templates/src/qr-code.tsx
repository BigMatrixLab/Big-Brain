import { create } from "qrcode";
import { PAPER } from "./paper";

/**
 * SVG path for a QR code: one 1x1 square per dark module, offset by a
 * quiet zone. Synchronous, so it renders in the static build and in print.
 */
export function qrPath(value: string, quietZone = 2): { path: string; size: number } {
  const { modules } = create(value, { errorCorrectionLevel: "M" });
  const n = modules.size;
  let path = "";
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) {
      if (modules.get(row, col)) path += `M${col + quietZone} ${row + quietZone}h1v1h-1z`;
    }
  }
  return { path, size: n + quietZone * 2 };
}

export interface QrCodeProps {
  value: string;
  /** CSS size, such as "22mm" or 96. */
  size?: string | number;
  /** Accessible name. */
  label?: string;
  className?: string;
}

/** A QR code as inline SVG. Black on white, so every phone camera reads it. */
export function QrCode({ value, size = "22mm", label = "QR code", className }: QrCodeProps) {
  const { path, size: box } = qrPath(value);
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${box} ${box}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={className}
    >
      <rect width={box} height={box} fill={PAPER.paper} />
      <path d={path} fill={PAPER.ink} />
    </svg>
  );
}
