/**
 * Plays a short two-note chime for a sound effect message. Sounds play only
 * when someone taps them (feature plan, Chat), so this runs from a click.
 * Generated with Web Audio, like the design system's SoundKit; no files to load.
 */
export function playSoundEffect(): void {
  const AudioCtx = typeof window === "undefined" ? undefined : window.AudioContext;
  if (!AudioCtx) return;
  const ctx = new AudioCtx();
  [660, 880].forEach((frequency, i) => {
    const start = ctx.currentTime + i * 0.12;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(0.15, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.25);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.3);
  });
  window.setTimeout(() => void ctx.close(), 800);
}
