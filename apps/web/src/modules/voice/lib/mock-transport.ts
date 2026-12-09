"use client";

import type { VoiceTrackKind } from "@big-brain/types";
import type { ConnectionStats, MediaTransport, Rid, ShareHealth, TrackKey, TransportEvents, VideoStats, WantedTrack } from "./transport";

/*
 * Media for the mock API: no SFU. Remote cameras and streams are small canvases
 * drawn a few times a second (a preview layer is 2 fps), so the room, the
 * watching view and the fan show moving pictures in development and e2e tests.
 * Remote microphones are silent.
 */

const SHADES = ["#3b3f46", "#4a4238", "#2f3b45", "#45394a", "#3a4436"];

interface Fake {
  canvas: HTMLCanvasElement;
  timer: ReturnType<typeof setInterval>;
  track: MediaStreamTrack;
  fps: number;
}

export class MockTransport implements MediaTransport {
  private readonly fakes = new Map<TrackKey, Fake>();

  constructor(private readonly events: TransportEvents) {}

  async start(): Promise<void> {
    this.events.onState("ok");
  }

  async publish(): Promise<void> {}

  async replace(): Promise<void> {}

  async unpublish(_names: VoiceTrackKind[]): Promise<void> {}

  async pull(tracks: WantedTrack[]): Promise<void> {
    for (const t of tracks) {
      const key = `${t.deviceId}:${t.name}`;
      if (this.fakes.has(key) || (t.name !== "camera" && t.name !== "screen")) continue;
      const fake = this.draw(key, t.name, t.rid);
      if (fake) {
        this.fakes.set(key, fake);
        this.events.onTrack(key, fake.track);
      }
    }
  }

  async drop(keys: TrackKey[]): Promise<void> {
    for (const key of keys) {
      const fake = this.fakes.get(key);
      if (!fake) continue;
      clearInterval(fake.timer);
      fake.track.stop();
      this.fakes.delete(key);
      this.events.onTrack(key, null);
    }
  }

  /** A different layer is a different frame rate: draw the track again at the new rate. */
  async setLayer(key: TrackKey, rid: Rid): Promise<void> {
    const old = this.fakes.get(key);
    if (!old) return;
    const name = key.split(":")[1] as VoiceTrackKind;
    clearInterval(old.timer);
    old.track.stop();
    const fake = this.draw(key, name, rid);
    if (!fake) return;
    this.fakes.set(key, fake);
    this.events.onTrack(key, fake.track);
  }

  async tune(): Promise<void> {}

  async stats(): Promise<ConnectionStats> {
    return { rttMs: 38, lossPct: 0, sendKbps: 48, receiveKbps: 620 };
  }

  async videoStats(key: TrackKey): Promise<VideoStats | null> {
    const fake = this.fakes.get(key);
    return fake ? { width: fake.canvas.width, height: fake.canvas.height, fps: fake.fps, kbps: null } : null;
  }

  /** No encoder here: nothing goes out. */
  async sentVideoStats(): Promise<VideoStats | null> {
    return null;
  }

  async shareHealth(): Promise<ShareHealth | null> {
    return null;
  }

  /** Remote microphones are silent here: nothing to check. */
  async audioPackets(): Promise<number | null> {
    return null;
  }

  close(): void {
    void this.drop([...this.fakes.keys()]);
  }

  private draw(key: TrackKey, name: VoiceTrackKind, rid: Rid | undefined): Fake | null {
    if (typeof document === "undefined") return null;
    const canvas = document.createElement("canvas");
    const screen = name === "screen";
    canvas.width = screen ? (rid === "p" ? 480 : 1280) : 320;
    canvas.height = screen ? (rid === "p" ? 270 : 720) : 240;
    const ctx = canvas.getContext("2d");
    if (!ctx || typeof canvas.captureStream !== "function") return null;
    const shade = SHADES[[...key].reduce((a, c) => a + c.charCodeAt(0), 0) % SHADES.length] ?? "#333";
    let frame = 0;
    const paint = () => {
      frame++;
      ctx.fillStyle = screen ? "#161618" : shade;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      if (screen) {
        // An abstract code editor: lines that scroll slowly.
        for (let i = 0; i < 16; i++) {
          const w = 80 + ((i * 53 + frame * 7) % 360);
          ctx.fillStyle = i % 5 === 0 ? "#c9a465" : "#45454c";
          ctx.fillRect(120, 30 + i * 19, w, 7);
        }
        ctx.fillStyle = "#121214";
        ctx.fillRect(0, 0, 100, canvas.height);
      } else {
        ctx.fillStyle = "#8c8379";
        ctx.beginPath();
        ctx.arc(160, 95 + Math.sin(frame / 3) * 3, 38, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#3d4652";
        ctx.fillRect(90, 160, 140, 90);
      }
    };
    paint();
    const fps = rid === "p" ? 3 : 12;
    const stream = canvas.captureStream(fps);
    const track = stream.getVideoTracks()[0];
    if (!track) return null;
    return { canvas, track, fps, timer: setInterval(paint, 1000 / fps) };
  }
}
