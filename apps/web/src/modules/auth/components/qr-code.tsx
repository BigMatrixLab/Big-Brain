"use client";

import { useMemo } from "react";
import { create } from "qrcode";
import { cx } from "@big-brain/ui";

/**
 * QR code drawn as SVG in the browser. Scanners need dark squares on a light
 * background, so in dark mode and FUI the token colours swap: the paper uses
 * `--text` and the squares use `--bg`. No raw colours.
 */
const PAPER =
  "bg-surface text-text [[data-mode=dark]_&]:bg-text [[data-mode=dark]_&]:text-bg fui:bg-text fui:text-bg " +
  "[@media(prefers-color-scheme:dark)]:[[data-mode=auto]_&]:bg-text [@media(prefers-color-scheme:dark)]:[[data-mode=auto]_&]:text-bg";

export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const qr = create(value, { errorCorrectionLevel: "M" });
    const n = qr.modules.size;
    let d = "";
    for (let row = 0; row < n; row += 1) {
      for (let col = 0; col < n; col += 1) {
        if (qr.modules.get(row, col)) d += `M${col} ${row}h1v1h-1z`;
      }
    }
    return { size: n, path: d };
  }, [value]);

  // Four-module quiet zone, as the QR standard asks.
  const quiet = 4;
  return (
    <span className={cx("inline-block rounded-control border border-separator p-1 fui:rounded-none", PAPER, className)}>
      <svg
        role="img"
        aria-label={label}
        viewBox={`${-quiet} ${-quiet} ${size + quiet * 2} ${size + quiet * 2}`}
        shapeRendering="crispEdges"
        className="block size-full"
      >
        <path d={path} fill="currentColor" />
      </svg>
    </span>
  );
}
