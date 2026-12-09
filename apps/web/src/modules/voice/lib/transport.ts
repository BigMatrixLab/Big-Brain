"use client";

import type { VoiceJoinResult, VoiceRoomMode, VoiceTrackKind } from "@big-brain/types";

/*
 * How the engine sends and receives media. RtcTransport talks to Cloudflare
 * Realtime through the API (rtc-transport.ts); MockTransport fakes remote video
 * for the mock API (mock-transport.ts), so the UI works without an SFU.
 */

export type Rid = "f" | "h" | "q" | "p";

/** "deviceId:name", the key of a remote track. */
export type TrackKey = string;

export const trackKey = (deviceId: string, name: VoiceTrackKind): TrackKey => `${deviceId}:${name}`;

export interface OutgoingTrack {
  name: VoiceTrackKind;
  track: MediaStreamTrack;
  encodings?: RTCRtpEncodingParameters[];
}

export interface WantedTrack {
  deviceId: string;
  name: VoiceTrackKind;
  rid?: Rid;
}

export interface ConnectionStats {
  rttMs: number | null;
  lossPct: number | null;
  sendKbps: number | null;
  receiveKbps: number | null;
}

export interface VideoStats {
  width: number | null;
  height: number | null;
  fps: number | null;
  kbps: number | null;
  /** Sending only: what holds the encoder back right now (Chrome's qualityLimitationReason), or null. */
  limit?: "bandwidth" | "cpu" | null;
}

/** How one of this device's own video tracks is going out, read every second while sharing (see ShareGovernor). */
export interface ShareHealth {
  /** Frames per second leaving the encoder. */
  fps: number | null;
  /** Frames per second coming from the capture; far above `fps` means frames are being dropped. */
  sourceFps: number | null;
  height: number | null;
  /** What holds the encoder back right now (Chrome's qualityLimitationReason), or null. */
  limit: "bandwidth" | "cpu" | null;
  /** The browser's estimate of the upload available, in kbps. */
  availableKbps: number | null;
}

export interface MediaTransport {
  /** Opens the connection with the join's session and TURN servers. */
  start(join: VoiceJoinResult, mode: VoiceRoomMode): Promise<void>;
  publish(tracks: OutgoingTrack[]): Promise<void>;
  /** Swaps the source of a published track (another microphone) without renegotiating. */
  replace(name: VoiceTrackKind, track: MediaStreamTrack): Promise<void>;
  unpublish(names: VoiceTrackKind[]): Promise<void>;
  pull(tracks: WantedTrack[]): Promise<void>;
  drop(keys: TrackKey[]): Promise<void>;
  setLayer(key: TrackKey, rid: Rid): Promise<void>;
  /** Retunes a published video track's layers (bitrate, frame rate) and what gives way first, without renegotiating. */
  tune(name: VoiceTrackKind, encodings: RTCRtpEncodingParameters[], degradation?: RTCDegradationPreference): Promise<void>;
  stats(): Promise<ConnectionStats>;
  /** Size, frame rate and bitrate of one received video track, for the Connection panel. */
  videoStats(key: TrackKey): Promise<VideoStats | null>;
  /** The same for one of this device's own video tracks as it goes out (the share), with what limits it. */
  sentVideoStats(name: VoiceTrackKind): Promise<VideoStats | null>;
  /** The same, without touching the Connection panel's counters, for the share's automatic quality. Null when unknown. */
  shareHealth(name: VoiceTrackKind): Promise<ShareHealth | null>;
  /** Packets received so far on one pulled audio track, or null when unknown (the silent-track check). */
  audioPackets(key: TrackKey): Promise<number | null>;
  close(): void;
}

export interface TransportEvents {
  /** A remote track arrived, or went (null). */
  onTrack(key: TrackKey, track: MediaStreamTrack | null): void;
  /** The media connection dropped ("lost"), recovered ("ok") or failed for good ("failed"). */
  onState(state: "ok" | "lost" | "failed"): void;
}
