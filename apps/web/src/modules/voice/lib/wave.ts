/** Bars in the minimized bubble's wave. */
export const WAVE_BARS = 5;

/** Mic level (0 to 100) as a 0 to 1 strength: normal speech sits around 20 to 50. */
export function levelStrength(level: number): number {
  return Math.max(0, Math.min(1, level / 50));
}

/**
 * Height of one bar, 0.2 to 1: still a small wave at silence, and moving with the voice. `ms` is the clock, so the
 * bars ripple instead of rising together.
 */
export function barScale(strength: number, ms: number, index: number): number {
  const ripple = 0.55 + 0.45 * Math.sin(ms / 110 + index * 1.4);
  return Math.max(0.2, Math.min(1, 0.2 + strength * ripple * 0.8));
}
