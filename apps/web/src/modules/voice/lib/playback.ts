"use client";

import { audioContext, audioRunning, onAudioChange, takeAudioStopped } from "./sounds";

/*
 * Plays remote microphones and stream sound through Web Audio, so each person can
 * be set from 0 to 200 percent. Chrome only feeds a remote WebRTC track into
 * Web Audio while a media element holds it, so an <audio> keeps each one alive.
 *
 * Never silent: while the AudioContext is not running (the browser has not let it start yet, or suspended it),
 * the <audio> element itself plays the person, at up to 100 percent, and Web Audio takes over again once the
 * context runs. A play() the browser refused is tried again on the next click or key press.
 */

interface Line {
  element: HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
  source: MediaStreamAudioSourceNode | null;
  gain: GainNode | null;
  userId: string;
  volume: number;
}

export class Playback {
  private readonly lines = new Map<string, Line>();
  private sinkId = "";

  constructor() {
    if (typeof window !== "undefined") onAudioChange(() => this.refresh());
  }

  add(key: string, track: MediaStreamTrack, userId: string, volume: number): void {
    this.remove(key);
    const stream = new MediaStream([track]);
    const element = new Audio() as Line["element"];
    element.autoplay = true;
    element.srcObject = stream;
    if (this.sinkId && element.setSinkId) void element.setSinkId(this.sinkId).catch(() => undefined);
    const ctx = audioContext();
    let source: MediaStreamAudioSourceNode | null = null;
    let gain: GainNode | null = null;
    if (ctx) {
      try {
        source = ctx.createMediaStreamSource(stream);
        gain = ctx.createGain();
        source.connect(gain).connect(ctx.destination);
      } catch {
        // No Web Audio for this track: the element plays it.
        source = null;
        gain = null;
      }
    }
    const line: Line = { element, source, gain, userId, volume };
    this.lines.set(key, line);
    this.route(line);
    this.play(line);
  }

  remove(key: string): void {
    const line = this.lines.get(key);
    if (!line) return;
    line.source?.disconnect();
    line.gain?.disconnect();
    line.element.pause();
    line.element.srcObject = null;
    this.lines.delete(key);
  }

  /** Sets every line's gain: volume per person, times zero while deafened. */
  apply(volumeOf: (userId: string) => number): void {
    for (const line of this.lines.values()) {
      line.volume = volumeOf(line.userId);
      this.route(line);
    }
  }

  /** Fills in whose each line is, for lines that arrived before the room said whose device it was. */
  relabel(userOf: (key: string) => string): void {
    for (const [key, line] of this.lines) {
      const id = userOf(key);
      if (id) line.userId = id;
    }
  }

  /** Speaker choice from Settings (Chrome and Edge; others keep the default output). */
  async setSink(deviceId: string): Promise<void> {
    if (deviceId === this.sinkId) return;
    this.sinkId = deviceId;
    for (const line of this.lines.values()) if (line.element.setSinkId) void line.element.setSinkId(deviceId).catch(() => undefined);
    const ctx = audioContext() as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!ctx?.setSinkId) return;
    try {
      await ctx.setSinkId(deviceId);
    } catch {
      // The device went away; keep the default.
    }
  }

  clear(): void {
    for (const key of [...this.lines.keys()]) this.remove(key);
  }

  /** The page is back from the background: every line checks how it plays, and plays (a paused element restarts). */
  revive(): void {
    this.refresh();
  }

  /**
   * The context started or stopped, or the page was clicked: every line plays the right way, and plays. After the
   * context had stopped (another app took the audio, the phone locked), the lines get new Web Audio nodes: iOS can
   * report the context running again while the old nodes stay silent, which sounds like a call gone very quiet.
   */
  private refresh(): void {
    if (audioRunning() && takeAudioStopped()) for (const line of this.lines.values()) this.rebuild(line);
    for (const line of this.lines.values()) {
      this.route(line);
      this.play(line);
    }
  }

  private rebuild(line: Line): void {
    const ctx = audioContext();
    const stream = line.element.srcObject;
    if (!ctx || !(stream instanceof MediaStream)) return;
    line.source?.disconnect();
    line.gain?.disconnect();
    try {
      line.source = ctx.createMediaStreamSource(stream);
      line.gain = ctx.createGain();
      line.source.connect(line.gain).connect(ctx.destination);
    } catch {
      // No Web Audio for this track any more: the element plays it.
      line.source = null;
      line.gain = null;
    }
  }

  /** Web Audio while the context runs (any volume up to 200 percent); the element itself otherwise. */
  private route(line: Line): void {
    const volume = Math.max(0, line.volume);
    const viaContext = line.gain !== null && audioRunning();
    line.element.muted = viaContext;
    line.element.volume = viaContext ? 1 : Math.min(1, volume);
    if (line.gain) line.gain.gain.value = viaContext ? volume : 0;
  }

  private play(line: Line): void {
    if (!line.element.paused) return;
    void line.element.play().catch(() => undefined);
  }
}
