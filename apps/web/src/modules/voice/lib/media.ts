"use client";

import type { VoiceRoomMode, VoiceShareMode } from "@big-brain/types";
import type { VoicePrefs } from "./prefs";

/*
 * Local media: microphone, camera and screen capture, an input level meter, and
 * the Opus settings written into the SDP offer. Noise suppression uses the
 * browser's own filter (getUserMedia constraints); decision 0016 says why there
 * is no RNNoise worklet yet.
 */

export type ShareSurface = "screen" | "window" | "tab";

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
 * A stream sends two layers: full quality for the watcher in focus, and a ~320px,
 * 2 fps preview for live cards. This keeps all-day streaming inside the free tier.
 */
export function screenLayers(mode: VoiceShareMode, width: number): RTCRtpEncodingParameters[] {
  return [
    { rid: "f", maxBitrate: mode === "detail" ? 2_500_000 : 3_000_000, maxFramerate: mode === "detail" ? 15 : 30 },
    { rid: "p", scaleResolutionDownBy: Math.max(1, width / 320), maxBitrate: 150_000, maxFramerate: 2 },
  ];
}

export interface ScreenCapture {
  video: MediaStreamTrack;
  audio: MediaStreamTrack | null;
}

/** Opens the browser's own picker. "Text and detail" is 1080p up to 15 fps; "Motion" is 720p at 30 fps. */
export async function getScreen(surface: ShareSurface, mode: VoiceShareMode, withAudio: boolean): Promise<ScreenCapture> {
  const detail = mode === "detail";
  const options = {
    video: {
      displaySurface: surface === "screen" ? "monitor" : surface === "window" ? "window" : "browser",
      width: { ideal: detail ? 1920 : 1280 },
      height: { ideal: detail ? 1080 : 720 },
      frameRate: { ideal: detail ? 15 : 30, max: detail ? 15 : 60 },
    },
    audio: withAudio,
    selfBrowserSurface: "exclude",
    systemAudio: withAudio ? "include" : "exclude",
    surfaceSwitching: "include",
  } as DisplayMediaStreamOptions;
  const stream = await navigator.mediaDevices.getDisplayMedia(options);
  const video = stream.getVideoTracks()[0];
  if (!video) throw new Error("Nothing to share");
  video.contentHint = detail ? "detail" : "motion";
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
