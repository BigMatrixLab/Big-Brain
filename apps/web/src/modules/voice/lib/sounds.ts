"use client";

/*
 * Short sounds made in the browser with Web Audio: join and leave, the DM ring,
 * and the soundboard. No audio files to download or license.
 */

let shared: AudioContext | null = null;
const watchers = new Set<() => void>();
let watching = false;

function notify(): void {
  for (const w of watchers) w();
}

/** The context stopped at some point (suspended or, on iOS, interrupted) since this was last read. */
let stopped = false;
let retry: ReturnType<typeof setTimeout> | undefined;

/** Resumes the shared context (it needs a click or key press first in most browsers), then tells the watchers. */
function wake(): void {
  const ctx = shared;
  if (!ctx) return notify();
  if (ctx.state === "running") return notify();
  void ctx.resume().then(notify, notify);
}

/**
 * Back on the page: iOS keeps the context "interrupted" for a moment after another app had the audio, and refuses
 * resume() until then. Ask again every half second, for up to 5 seconds.
 */
function wakeSoon(tries = 10): void {
  if (retry) clearTimeout(retry);
  retry = undefined;
  wake();
  if (tries <= 1) return;
  retry = setTimeout(() => {
    retry = undefined;
    if (shared && shared.state !== "running" && shared.state !== "closed" && document.visibilityState === "visible") wakeSoon(tries - 1);
  }, 500);
}

/** True once after the shared context stopped and started again: the call's sound lines then rebuild their nodes. */
export function takeAudioStopped(): boolean {
  const was = stopped;
  stopped = false;
  return was;
}

/**
 * Keeps call sound playing: the browser starts an AudioContext suspended until the page was clicked, and can
 * suspend it later (another app took the speakers, the phone locked). Every click, key press and return to the tab
 * resumes it, and the call's audio lines re-check how they play (playback.ts).
 */
function keepRunning(ctx: AudioContext): void {
  ctx.addEventListener("statechange", () => {
    if (ctx.state !== "running" && ctx.state !== "closed") {
      stopped = true;
      void ctx.resume().catch(() => undefined);
    }
    notify();
  });
  if (watching) return;
  watching = true;
  for (const type of ["pointerdown", "keydown", "touchend"]) window.addEventListener(type, wake, { capture: true, passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") wakeSoon();
  });
  window.addEventListener("pageshow", () => wakeSoon());
}

export function audioContext(): AudioContext | null {
  if (typeof window === "undefined" || typeof AudioContext === "undefined") return null;
  if (shared?.state === "closed") shared = null;
  if (!shared) {
    shared = new AudioContext({ latencyHint: "interactive" });
    keepRunning(shared);
  }
  if (shared.state !== "running") void shared.resume().catch(() => undefined);
  return shared;
}

/** True while the shared context plays sound. */
export function audioRunning(): boolean {
  return shared?.state === "running";
}

/** Called whenever the shared context may have started or stopped playing, and on every click or key press. */
export function onAudioChange(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => watchers.delete(watcher);
}

interface Note {
  freq: number;
  at: number;
  len: number;
  type?: OscillatorType;
  gain?: number;
  slide?: number;
}

function play(notes: Note[], volume = 0.18): void {
  const ctx = audioContext();
  if (!ctx) return;
  const now = ctx.currentTime + 0.01;
  for (const n of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = n.type ?? "sine";
    osc.frequency.setValueAtTime(n.freq, now + n.at);
    if (n.slide) osc.frequency.exponentialRampToValueAtTime(n.slide, now + n.at + n.len);
    const peak = volume * (n.gain ?? 1);
    gain.gain.setValueAtTime(0.0001, now + n.at);
    gain.gain.exponentialRampToValueAtTime(peak, now + n.at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + n.at + n.len);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + n.at);
    osc.stop(now + n.at + n.len + 0.05);
  }
}

function noise(at: number, len: number, volume: number): void {
  const ctx = audioContext();
  if (!ctx) return;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  gain.gain.value = volume;
  src.buffer = buffer;
  src.connect(gain).connect(ctx.destination);
  src.start(ctx.currentTime + at);
}

export const playJoin = () => play([{ freq: 523, at: 0, len: 0.12 }, { freq: 784, at: 0.09, len: 0.18 }]);
export const playLeave = () => play([{ freq: 659, at: 0, len: 0.12 }, { freq: 440, at: 0.09, len: 0.2 }]);

/** One ring: two soft rising tones. The call card repeats it every 2 seconds. */
export const playRing = () => play([{ freq: 660, at: 0, len: 0.35, gain: 0.8 }, { freq: 880, at: 0.4, len: 0.45, gain: 0.8 }], 0.14);

export type SoundId = "chime" | "pop" | "drum" | "tada" | "boo" | "applause";

export const SOUNDBOARD: { id: SoundId; label: string }[] = [
  { id: "chime", label: "Chime" },
  { id: "pop", label: "Pop" },
  { id: "drum", label: "Drum roll" },
  { id: "tada", label: "Fanfare" },
  { id: "boo", label: "Boo" },
  { id: "applause", label: "Applause" },
];

export function playSound(id: string): void {
  switch (id) {
    case "chime":
      return play([{ freq: 1047, at: 0, len: 0.5 }, { freq: 1319, at: 0.12, len: 0.6 }, { freq: 1568, at: 0.24, len: 0.8 }], 0.12);
    case "pop":
      return play([{ freq: 900, at: 0, len: 0.08, slide: 300 }], 0.25);
    case "drum":
      for (let i = 0; i < 12; i++) noise(i * 0.06, 0.05, 0.12 + i * 0.01);
      return play([{ freq: 110, at: 0.75, len: 0.4, type: "triangle", gain: 1.5 }]);
    case "tada":
      return play([{ freq: 523, at: 0, len: 0.15, type: "triangle" }, { freq: 659, at: 0.15, len: 0.15, type: "triangle" }, { freq: 784, at: 0.3, len: 0.5, type: "triangle" }]);
    case "boo":
      return play([{ freq: 220, at: 0, len: 0.8, type: "sawtooth", slide: 140, gain: 0.5 }]);
    case "applause":
      for (let i = 0; i < 20; i++) noise(i * 0.05 + Math.random() * 0.03, 0.06, 0.08);
      return;
  }
}
