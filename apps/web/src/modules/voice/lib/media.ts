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
 * A share sends two layers: full quality for the people watching it (native size up to 1080p, 30 fps, never
 * scaled down), and a ~480px, 3 fps preview for its tile in the grid.
 * Sharp text (detail): 6 Mbps. Smooth motion: 8 Mbps.
 */
export function screenLayers(mode: VoiceShareMode, width: number, height = (width * 9) / 16): RTCRtpEncodingParameters[] {
  return [
    { rid: "f", scaleResolutionDownBy: 1, maxBitrate: shareBitrate(height, mode), maxFramerate: 30 },
    // The card in the grid: about 640px wide at 5 fps, sharp enough to read headings before you open it.
    { rid: "p", scaleResolutionDownBy: Math.max(1, width / 640), maxBitrate: 500_000, maxFramerate: 5 },
  ];
}

/** What the sharer picks under More, Share quality. Auto: the screen's own size, up to 1080p. */
export type ShareResolution = "auto" | 1080 | 720 | 480 | 360;
export const SHARE_RESOLUTIONS: ShareResolution[] = ["auto", 1080, 720, 480, 360];

/** The full layer's bitrate for a share this tall: 6 Mbps at 1080p down to 1 Mbps at 360p; motion a third more. */
export function shareBitrate(height: number, mode: VoiceShareMode): number {
  const base = height >= 1000 ? 6_000_000 : height >= 700 ? 3_500_000 : height >= 460 ? 1_800_000 : 1_000_000;
  return mode === "motion" ? Math.round(base * 1.33) : base;
}

/** Capture size for a chosen quality. The browser keeps the screen's shape and scales it down to fit. */
export function shareConstraints(res: ShareResolution): MediaTrackConstraints {
  const h = res === "auto" ? 1080 : res;
  return { width: { max: Math.round((h * 16) / 9) }, height: { max: h }, frameRate: { ideal: 30, max: 30 } };
}

/**
 * When bandwidth runs short: sharp text keeps its resolution and drops frames; smooth motion keeps its frames.
 * Chrome reads the same from the track's contentHint; this also tells the sender.
 */
export function screenDegradation(mode: VoiceShareMode): RTCDegradationPreference {
  return mode === "detail" ? "maintain-resolution" : "maintain-framerate";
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
    video: shareConstraints(res),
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
