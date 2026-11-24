"use client";

import { audioContext } from "./sounds";

/*
 * Plays remote microphones and stream sound through Web Audio, so each person can
 * be set from 0 to 200 percent. Chrome only feeds a remote WebRTC track into
 * Web Audio while a media element holds it, so a muted <audio> keeps each one alive.
 */

interface Line {
  element: HTMLAudioElement;
  source: MediaStreamAudioSourceNode;
  gain: GainNode;
  userId: string;
}

export class Playback {
  private readonly lines = new Map<string, Line>();
  private sinkId = "";

  add(key: string, track: MediaStreamTrack, userId: string, volume: number): void {
    this.remove(key);
    const ctx = audioContext();
    if (!ctx) return;
    const stream = new MediaStream([track]);
    const element = new Audio();
    element.muted = true;
    element.srcObject = stream;
    void element.play().catch(() => undefined);
    const source = ctx.createMediaStreamSource(stream);
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(ctx.destination);
    this.lines.set(key, { element, source, gain, userId });
  }

  remove(key: string): void {
    const line = this.lines.get(key);
    if (!line) return;
    line.source.disconnect();
    line.gain.disconnect();
    line.element.srcObject = null;
    this.lines.delete(key);
  }

  /** Sets every line's gain: volume per person, times zero while deafened. */
  apply(volumeOf: (userId: string) => number): void {
    for (const line of this.lines.values()) line.gain.gain.value = volumeOf(line.userId);
  }

  /** Speaker choice from Settings (Chrome and Edge; others keep the default output). */
  async setSink(deviceId: string): Promise<void> {
    if (deviceId === this.sinkId) return;
    const ctx = audioContext() as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (!ctx?.setSinkId) return;
    try {
      await ctx.setSinkId(deviceId);
      this.sinkId = deviceId;
    } catch {
      // The device went away; keep the default.
    }
  }

  clear(): void {
    for (const key of [...this.lines.keys()]) this.remove(key);
  }
}
