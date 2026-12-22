"use client";

import type { VoiceRoomMode, VoiceShareMode } from "@big-brain/types";
import type { VoicePrefs } from "./prefs";

/*
 * Local media: microphone, camera and screen capture, an input level meter, and
 * the Opus settings written into the SDP offer. Noise suppression uses the
 * browser's own filter (getUserMedia constraints); decision 0016 says why there
 * is no RNNoise worklet yet.
 */

export function micConstraints(prefs: VoicePrefs, mode: VoiceRoomMode): MediaTrackConstraints {
  const music = mode === "music";
  return {
    ...(prefs.micId ? { deviceId: { exact: prefs.micId } } : {}),
    // Music mode: no echo cancellation, noise removal or gain riding, stereo.
    echoCancellation: music ? false : prefs.echoCancellation,
    noiseSuppression: music ? false : prefs.noiseSuppression,
    autoGainControl: !music,
    channelCount: music ? 2 : 1,
    sampleRate: 48_000,
  };
}

export async function getMic(prefs: VoicePrefs, mode: VoiceRoomMode): Promise<MediaStreamTrack> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: micConstraints(prefs, mode) });
  const track = stream.getAudioTracks()[0];
  if (!track) throw new Error("No microphone");
  return track;
}

export async function getCamera(prefs: VoicePrefs): Promise<MediaStreamTrack> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { ...(prefs.cameraId ? { deviceId: { exact: prefs.cameraId } } : {}), width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
  });
  const track = stream.getVideoTracks()[0];
  if (!track) throw new Error("No camera");
  track.contentHint = "motion";
  return track;
}

/** Simulcast layers for a camera: full 720p, half and quarter. Viewers pull the one their tile needs. */
export const CAMERA_LAYERS: RTCRtpEncodingParameters[] = [
  { rid: "f", maxBitrate: 1_200_000 },
  { rid: "h", scaleResolutionDownBy: 2, maxBitrate: 400_000 },
  { rid: "q", scaleResolutionDownBy: 4, maxBitrate: 120_000 },
];

/**
 * A share goes out as ONE full-quality encoding, never simulcast. With a small preview layer beside it, the SFU
 * and the browser both fell back to that layer whenever bandwidth dipped (Cloudflare's asciibetical fallback,
 * Chrome feeding the lowest layer first), so people watching got a blurry 5 fps picture. Now everyone, the grid
 * card included, gets the same picture at the screen's own size, and the encoder spends the whole budget on it.
 * High priority: when the link is tight, the share keeps its bits and cameras give way.
 */
export function screenLayers(mode: VoiceShareMode, height: number): RTCRtpEncodingParameters[] {
  return [{ scaleResolutionDownBy: 1, maxBitrate: shareBitrate(height, mode), maxFramerate: shareFps(mode), priority: "high", networkPriority: "high" }];
}

/** What the sharer picks under More, Share quality. Auto: the screen's own size, up to 1440p. */
export type ShareResolution = "auto" | 1080 | 720 | 480 | 360;
export const SHARE_RESOLUTIONS: ShareResolution[] = ["auto", 1080, 720, 480, 360];

/** Sharp text: 30 fps. Smooth motion (video, scrolling, demos): 60 fps. */
export function shareFps(mode: VoiceShareMode): number {
  return mode === "motion" ? 60 : 30;
}

/**
 * The bitrate ceiling for a share this tall, enough for crisp text: 12 Mbps at 1440p, 8 Mbps at 1080p, down to
 * 1.2 Mbps at 360p. Smooth motion sends twice the frames, so half as much again.
 */
export function shareBitrate(height: number, mode: VoiceShareMode): number {
  const base = height >= 1300 ? 12_000_000 : height >= 1000 ? 8_000_000 : height >= 700 ? 4_500_000 : height >= 460 ? 2_200_000 : 1_200_000;
  return mode === "motion" ? Math.round(base * 1.5) : base;
}

/** Capture size and rate for a chosen quality. The browser keeps the screen's shape and scales it down to fit. */
export function shareConstraints(res: ShareResolution, mode: VoiceShareMode = "detail"): MediaTrackConstraints {
  const h = res === "auto" ? 1440 : res;
  const fps = shareFps(mode);
  return { width: { max: Math.round((h * 16) / 9) }, height: { max: h }, frameRate: { ideal: fps, max: fps } };
}

/**
 * When bandwidth runs short: sharp text keeps its resolution and drops frames; smooth motion keeps its frames.
 * Chrome reads the same from the track's contentHint; this also tells the sender.
 */
export function screenDegradation(mode: VoiceShareMode): RTCDegradationPreference {
  return mode === "detail" ? "maintain-resolution" : "maintain-framerate";
}

/** The lowest a share goes by itself: a share picked above 720p drops to 720p when the link cannot carry it, never lower. */
export const SHARE_FLOOR = 720;
/** How long a share must struggle before it drops to 720p. */
export const SHARE_LOWER_AFTER_MS = 5_000;
/** The encoder settling at the start of a share (the bandwidth estimate ramps up): not judged yet. */
const SHARE_START_GRACE_MS = 8_000;
/** After a switch, the new size settles before it is judged. */
const SHARE_SWITCH_GRACE_MS = 3_000;
/** Healthy this long at 720p, the share tries the quality picked again; doubles each time that fails, up to 5 minutes. */
const SHARE_RESTORE_AFTER_MS = 30_000;
const SHARE_RESTORE_MAX_MS = 300_000;
/** A restore that holds this long counts as a success: the wait goes back to 30 seconds. */
const SHARE_RESTORE_HELD_MS = 60_000;

/** The tallest capture a pick allows. */
export function shareHeight(res: ShareResolution): number {
  return res === "auto" ? 1440 : res;
}

export interface ShareSample {
  fps: number | null;
  sourceFps: number | null;
  height: number | null;
  limit: "bandwidth" | "cpu" | null;
  availableKbps: number | null;
}

/**
 * Struggling: the browser says bandwidth or the processor holds the encoder back, or the encoder sends well under
 * half the frames the capture gives it (the picture stutters or stops). A still screen gives few frames and sends
 * the same few, so it never counts.
 */
export function shareStruggling(s: ShareSample): boolean {
  if (s.limit !== null) return true;
  return s.sourceFps !== null && s.fps !== null && s.sourceFps >= 8 && s.fps < s.sourceFps * 0.5;
}

/**
 * Automatic share quality. Sends the quality the sharer picked; a pick above 720p (Auto, 1080p) that struggles for
 * 5 seconds in a row drops to 720p at the same frame rate, never lower. Healthy for 30 seconds at 720p, it tries the
 * pick again, and waits twice as long each time that fails. Picks of 720p and below are never changed. Pure: the
 * engine feeds it a sample a second and applies what it says.
 */
export class ShareGovernor {
  private lowered = false;
  private badSince: number | null = null;
  private goodSince: number | null = null;
  private quietUntil: number;
  private restoreAfter = SHARE_RESTORE_AFTER_MS;
  private restoredAt: number | null = null;

  constructor(
    readonly picked: ShareResolution,
    now: number,
  ) {
    this.quietUntil = now + SHARE_START_GRACE_MS;
  }

  get isLowered(): boolean {
    return this.lowered;
  }

  /** What to capture now. */
  get effective(): ShareResolution {
    return this.lowered ? SHARE_FLOOR : this.picked;
  }

  next(s: ShareSample, mode: VoiceShareMode, now: number): "lower" | "restore" | null {
    if (shareHeight(this.picked) <= SHARE_FLOOR) return null;
    if (now < this.quietUntil) {
      this.badSince = null;
      this.goodSince = null;
      return null;
    }
    if (shareStruggling(s)) {
      this.goodSince = null;
      // Only a capture taller than 720p has anything to give.
      if (this.lowered || (s.height !== null && s.height <= SHARE_FLOOR + 40)) return null;
      this.badSince ??= now;
      if (now - this.badSince < SHARE_LOWER_AFTER_MS) return null;
      // Struggling again soon after trying the pick: wait longer before the next try.
      if (this.restoredAt !== null && now - this.restoredAt < SHARE_RESTORE_HELD_MS) this.restoreAfter = Math.min(SHARE_RESTORE_MAX_MS, this.restoreAfter * 2);
      this.lowered = true;
      this.badSince = null;
      this.restoredAt = null;
      this.quietUntil = now + SHARE_SWITCH_GRACE_MS;
      return "lower";
    }
    this.badSince = null;
    if (!this.lowered) {
      if (this.restoredAt !== null && now - this.restoredAt >= SHARE_RESTORE_HELD_MS) {
        this.restoreAfter = SHARE_RESTORE_AFTER_MS;
        this.restoredAt = null;
      }
      return null;
    }
    this.goodSince ??= now;
    if (now - this.goodSince < this.restoreAfter) return null;
    // The link should carry a good 720p with room to spare before a bigger picture is tried.
    if (s.availableKbps !== null && s.availableKbps * 1000 < shareBitrate(SHARE_FLOOR, mode) * 0.5) return null;
    this.lowered = false;
    this.goodSince = null;
    this.restoredAt = now;
    this.quietUntil = now + SHARE_SWITCH_GRACE_MS;
    return "restore";
  }
}

const QUALITY_STEPS = [2160, 1440, 1080, 720, 480, 360, 240];

/**
 * The quality word for a picture this size ("1080p", "720p"), as the sharer picks it: the 16:9 box it fits in.
 * A window a little shorter than its box (1920 x 1043) still reads 1080p; a size between steps takes the step below.
 */
export function qualityLabel(width: number, height: number): string | null {
  if (!(width > 0) || !(height > 0)) return null;
  const box = Math.max(height, (width * 9) / 16);
  const step = QUALITY_STEPS.find((s) => box >= s * 0.94);
  return `${step ?? Math.round(box)}p`;
}

export interface ScreenCapture {
  video: MediaStreamTrack;
  audio: MediaStreamTrack | null;
}

/**
 * Opens the browser's own picker straight away: it asks what to share (screen, window or tab) and, in Chrome and
 * Edge, whether to share the sound. The share starts as sharp text; "Smooth motion" switches it later.
 */
export async function getScreen(mode: VoiceShareMode = "detail", res: ShareResolution = "auto"): Promise<ScreenCapture> {
  const withAudio = canShareAudio();
  const options = {
    video: shareConstraints(res, mode),
    audio: withAudio,
    selfBrowserSurface: "exclude",
    systemAudio: withAudio ? "include" : "exclude",
    surfaceSwitching: "include",
  } as DisplayMediaStreamOptions;
  const stream = await navigator.mediaDevices.getDisplayMedia(options);
  const video = stream.getVideoTracks()[0];
  if (!video) throw new Error("Nothing to share");
  video.contentHint = mode === "detail" ? "detail" : "motion";
  return { video, audio: stream.getAudioTracks()[0] ?? null };
}

/** Chrome and Edge share tab or system sound; Safari and Firefox do not. */
export function canShareAudio(userAgent: string = typeof navigator === "undefined" ? "" : navigator.userAgent): boolean {
  return /Chrome|Edg\//.test(userAgent) && !/Firefox|FxiOS|CriOS/.test(userAgent);
}

/**
 * Opus in the offer: forward error correction and discontinuous transmission for
 * voice (64 kbps mono, silence costs almost nothing); 128 kbps stereo for music.
 */
export function tuneOpus(sdp: string, mode: VoiceRoomMode): string {
  const match = /a=rtpmap:(\d+) opus\/48000\/2/i.exec(sdp);
  if (!match) return sdp;
  const pt = match[1];
  const params = mode === "music" ? "stereo=1;sprop-stereo=1;maxaveragebitrate=128000;useinbandfec=1" : "useinbandfec=1;usedtx=1;maxaveragebitrate=64000";
  const line = new RegExp(`a=fmtp:${pt} ([^\\r\\n]*)`);
  if (line.test(sdp)) {
    return sdp.replace(line, (_all, existing: string) => {
      const keep = existing.split(";").filter((p) => p && !/^(stereo|sprop-stereo|maxaveragebitrate|useinbandfec|usedtx)=/.test(p));
      return `a=fmtp:${pt} ${[...keep, params].join(";")}`;
    });
  }
  return sdp.replace(match[0], `${match[0]}\r\na=fmtp:${pt} ${params}`);
}

/** Input level of a track, 0 to 100, from an analyser. Shared by the speaking ring and the mic test meter. */
export class LevelMeter {
  private readonly analyser: AnalyserNode;
  private readonly source: MediaStreamAudioSourceNode;
  private readonly data: Float32Array<ArrayBuffer>;

  constructor(track: MediaStreamTrack, ctx: AudioContext) {
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.source = ctx.createMediaStreamSource(new MediaStream([track]));
    this.source.connect(this.analyser);
    this.data = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
  }

  /** The analyser itself, passing the microphone through: other views (the voice orb) can tap it in the same context. */
  get node(): AnalyserNode {
    return this.analyser;
  }

  /** 0 (silence, -60 dB or less) to 100 (0 dB). */
  level(): number {
    this.analyser.getFloatTimeDomainData(this.data);
    let sum = 0;
    for (const v of this.data) sum += v * v;
    return levelFromRms(Math.sqrt(sum / this.data.length));
  }

  close(): void {
    this.source.disconnect();
  }
}

/** RMS amplitude to 0..100 over a 60 dB range. */
export function levelFromRms(rms: number): number {
  const db = 20 * Math.log10(Math.max(rms, 1e-6));
  return Math.round(Math.min(100, Math.max(0, ((db + 60) / 60) * 100)));
}

/** Phones' browsers have no screen capture (`getDisplayMedia`), so Share screen is offered only where it exists. */
export function screenShareSupported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function";
}
