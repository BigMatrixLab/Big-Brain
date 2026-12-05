const UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/**
 * "3.2 GB", "640 MB", "12 KB", "512 B". Units are 1,024 steps, like the file picker's sizes.
 * One decimal under 100 and none above, and a ".0" is dropped ("10 GB"). Grouping is en-GB.
 */
export function formatBytes(bytes: number): string {
  const safe = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
  let unit = 0;
  let value = safe;
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  if (unit === 0) return `${Math.round(value)} B`;
  const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  // A value like 1023.96 KB rounds up to 1,024: show it in the next unit instead.
  if (rounded >= 1024 && unit < UNITS.length - 1) return `1 ${UNITS[unit + 1]}`;
  return `${rounded.toLocaleString("en-GB", { maximumFractionDigits: 1 })} ${UNITS[unit]}`;
}
