"use client";

import type { VoiceJoinResult, VoiceRoomMode, VoiceTrackKind } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { tuneOpus } from "./media";
import { trackKey, type ConnectionStats, type MediaTransport, type OutgoingTrack, type Rid, type ShareHealth, type TrackKey, type TransportEvents, type VideoStats, type WantedTrack } from "./transport";

/**
 * Ends transceivers for good: stopped, their media sections are rejected in the next offer and dropped once it is
 * answered. Only marking them inactive kept the section, with the header extension ids the SFU gave it, and a later
 * share's new section then asked for the same id with another meaning: Chrome refused the offer ("RTP extension ID
 * reassignment not supported").
 */
function retire(transceivers: RTCRtpTransceiver[]): void {
  for (const t of transceivers) {
    if (typeof t.stop === "function") t.stop();
    else t.direction = "inactive";
  }
}

/*
 * One RTCPeerConnection to Cloudflare Realtime SFU, bundled, for everything this
 * device sends and receives. Every negotiation goes through the API (which checks
 * access) and runs one at a time in a queue, as the SFU expects.
 */
export class RtcTransport implements MediaTransport {
  private pc: RTCPeerConnection | null = null;
  private roomId = "";
  private session = { deviceId: "", sessionId: "" };
  private mode: VoiceRoomMode = "voice";
  private queue: Promise<unknown> = Promise.resolve();
  private readonly sent = new Map<VoiceTrackKind, RTCRtpTransceiver>();
  private readonly received = new Map<TrackKey, RTCRtpTransceiver>();
  private lastBytes = { at: 0, sent: 0, received: 0 };

  constructor(private readonly events: TransportEvents) {}

  /**
   * Runs one negotiation at a time. Each starts from a settled connection: an exchange that failed halfway (an SFU
   * offer applied but never answered) is rolled back first, and again after a task that fails, so one failure
   * does not block every later share, camera or pull ("cannot create an offer in a state other than stable").
   */
  private run<T>(task: () => Promise<T>): Promise<T> {
    const guarded = async () => {
      await this.settle();
      try {
        return await task();
      } catch (e) {
        await this.settle();
        throw e;
      }
    };
    const next = this.queue.then(guarded, guarded);
    this.queue = next.catch(() => undefined);
    return next;
  }

  /** Back to "stable" if an exchange was left open. */
  private async settle(): Promise<void> {
    const pc = this.pc;
    if (!pc || pc.signalingState === "stable" || pc.signalingState === "closed") return;
    await pc.setLocalDescription({ type: "rollback" }).catch(() => undefined);
  }

  async start(join: VoiceJoinResult, mode: VoiceRoomMode): Promise<void> {
    this.roomId = join.room.roomId;
    this.session = { deviceId: join.deviceId, sessionId: join.sessionId };
    this.mode = mode;
    const pc = new RTCPeerConnection({ iceServers: join.iceServers as RTCIceServer[], bundlePolicy: "max-bundle" });
    this.pc = pc;
    pc.addEventListener("connectionstatechange", () => {
      if (pc.connectionState === "connected") this.events.onState("ok");
      else if (pc.connectionState === "disconnected") this.events.onState("lost");
      else if (pc.connectionState === "failed") this.events.onState("failed");
    });
  }

  publish(tracks: OutgoingTrack[]): Promise<void> {
    return this.run(async () => {
      const pc = this.require();
      const added = tracks.map((t) => {
        const transceiver = pc.addTransceiver(t.track, { direction: "sendonly", ...(t.encodings ? { sendEncodings: t.encodings } : {}) });
        this.sent.set(t.name, transceiver);
        return { t, transceiver };
      });
      const offer = await pc.createOffer();
      const tuned = { type: offer.type, sdp: tuneOpus(offer.sdp ?? "", this.mode) } as RTCSessionDescriptionInit;
      await pc.setLocalDescription(tuned);
      const answer = await api.voice.publish(
        this.roomId,
        this.session,
        { type: "offer", sdp: tuned.sdp ?? "" },
        added.map(({ t, transceiver }) => ({ mid: transceiver.mid ?? "", name: t.name })),
      );
      await pc.setRemoteDescription(answer);
    });
  }

  async replace(name: VoiceTrackKind, track: MediaStreamTrack): Promise<void> {
    await this.sent.get(name)?.sender.replaceTrack(track);
  }

  unpublish(names: VoiceTrackKind[]): Promise<void> {
    return this.run(async () => {
      const pc = this.require();
      const gone = names.flatMap((n) => {
        const t = this.sent.get(n);
        this.sent.delete(n);
        return t?.mid ? [t] : [];
      });
      if (gone.length === 0) return;
      const mids = gone.map((t) => t.mid as string);
      retire(gone);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const answer = await api.voice.closeTracks(this.roomId, this.session, mids, names, { type: "offer", sdp: offer.sdp ?? "" });
      if (answer) await pc.setRemoteDescription(answer);
    });
  }

  pull(tracks: WantedTrack[]): Promise<void> {
    return this.run(async () => {
      const pc = this.require();
      // Only what the API takes: the engine's plan carries more (when the device joined).
      const wanted = tracks.map((t) => ({ deviceId: t.deviceId, name: t.name, ...(t.rid ? { rid: t.rid } : {}) }));
      const result = await api.voice.pull(this.roomId, this.session, wanted);
      if (result.offer) {
        await pc.setRemoteDescription(result.offer);
        // The SFU reuses sections of dropped tracks for new ones, and drop() set those inactive. The answer takes
        // the transceiver's own direction, so an inactive one would answer "inactive" and the new track would never
        // play (a person who left and came back stayed silent until a reload). Every pulled section receives.
        const mids = new Set(result.tracks.flatMap((t) => (t.mid ? [t.mid] : [])));
        for (const x of pc.getTransceivers()) {
          if (!x.mid || !mids.has(x.mid) || x.direction === "recvonly" || x.currentDirection === "stopped") continue;
          try {
            x.direction = "recvonly";
          } catch {
            // Stopped meanwhile; the SFU gives a new section next time.
          }
        }
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await api.voice.renegotiate(this.roomId, this.session, { type: "answer", sdp: answer.sdp ?? "" });
      }
      for (const t of result.tracks) {
        if (!t.mid) continue;
        const transceiver = pc.getTransceivers().find((x) => x.mid === t.mid);
        if (!transceiver) continue;
        const key = trackKey(t.deviceId, t.name as VoiceTrackKind);
        this.received.set(key, transceiver);
        this.events.onTrack(key, transceiver.receiver.track);
      }
    });
  }

  drop(keys: TrackKey[]): Promise<void> {
    return this.run(async () => {
      const pc = this.require();
      const gone = keys.flatMap((k) => {
        const t = this.received.get(k);
        this.received.delete(k);
        this.events.onTrack(k, null);
        return t?.mid ? [t] : [];
      });
      if (gone.length === 0) return;
      const mids = gone.map((t) => t.mid as string);
      // Pulled tracks: the SFU offered these sections, so they stay (inactive) for it to reuse; only our own
      // published sections are stopped (retire).
      for (const t of gone) t.direction = "inactive";
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const answer = await api.voice.closeTracks(this.roomId, this.session, mids, [], { type: "offer", sdp: offer.sdp ?? "" });
      if (answer) await pc.setRemoteDescription(answer);
    });
  }

  /**
   * Switches a pulled video to another layer. It waits its turn in the queue, so a switch asked for while the
   * first pull is still running (Watch right after someone goes live) is not lost; one retry covers a busy SFU.
   */
  setLayer(key: TrackKey, rid: Rid): Promise<void> {
    return this.run(async () => {
      const mid = this.received.get(key)?.mid;
      if (!mid) return;
      try {
        await api.voice.setLayer(this.roomId, this.session, mid, rid);
      } catch {
        await new Promise((r) => setTimeout(r, 500));
        await api.voice.setLayer(this.roomId, this.session, mid, rid);
      }
    });
  }

  async tune(name: VoiceTrackKind, encodings: RTCRtpEncodingParameters[], degradation?: RTCDegradationPreference): Promise<void> {
    const sender = this.sent.get(name)?.sender;
    if (!sender) return;
    const params = sender.getParameters();
    for (const e of params.encodings ?? []) {
      const want = encodings.find((x) => x.rid === e.rid) ?? (params.encodings.length === 1 ? encodings[0] : undefined);
      if (!want) continue;
      if (want.maxBitrate !== undefined) e.maxBitrate = want.maxBitrate;
      if (want.maxFramerate !== undefined) e.maxFramerate = want.maxFramerate;
      if (want.scaleResolutionDownBy !== undefined) e.scaleResolutionDownBy = want.scaleResolutionDownBy;
      if (want.priority !== undefined) e.priority = want.priority;
      if (want.networkPriority !== undefined) e.networkPriority = want.networkPriority;
    }
    if (degradation) (params as RTCRtpSendParameters & { degradationPreference?: RTCDegradationPreference }).degradationPreference = degradation;
    try {
      await sender.setParameters(params);
    } catch {
      // Older browsers refuse degradationPreference; keep the bitrates at least.
      delete (params as { degradationPreference?: unknown }).degradationPreference;
      await sender.setParameters(params).catch(() => undefined);
    }
  }

  private lastVideo = new Map<TrackKey, { at: number; bytes: number }>();

  async videoStats(key: TrackKey): Promise<VideoStats | null> {
    const receiver = this.received.get(key)?.receiver;
    if (!receiver) return null;
    const report = await receiver.getStats();
    let out: VideoStats | null = null;
    report.forEach((s: Record<string, unknown>) => {
      if (s.type !== "inbound-rtp" || s.kind !== "video") return;
      const now = performance.now();
      const bytes = typeof s.bytesReceived === "number" ? s.bytesReceived : 0;
      const last = this.lastVideo.get(key);
      this.lastVideo.set(key, { at: now, bytes });
      out = {
        width: typeof s.frameWidth === "number" ? s.frameWidth : null,
        height: typeof s.frameHeight === "number" ? s.frameHeight : null,
        fps: typeof s.framesPerSecond === "number" ? Math.round(s.framesPerSecond) : null,
        kbps: last && now > last.at ? Math.round(((bytes - last.bytes) * 8) / (now - last.at)) : null,
      };
    });
    return out;
  }

  private lastSent = new Map<VoiceTrackKind, { at: number; bytes: number }>();

  async sentVideoStats(name: VoiceTrackKind): Promise<VideoStats | null> {
    const sender = this.sent.get(name)?.sender;
    if (!sender) return null;
    const report = await sender.getStats();
    let width: number | null = null;
    let height: number | null = null;
    let fps: number | null = null;
    let bytes = 0;
    let limit: VideoStats["limit"] = null;
    report.forEach((s: Record<string, unknown>) => {
      if (s.type !== "outbound-rtp" || s.kind !== "video") return;
      if (typeof s.bytesSent === "number") bytes += s.bytesSent;
      if (typeof s.frameWidth === "number" && s.frameWidth > (width ?? 0)) {
        width = s.frameWidth;
        height = typeof s.frameHeight === "number" ? s.frameHeight : null;
        fps = typeof s.framesPerSecond === "number" ? Math.round(s.framesPerSecond) : null;
      }
      if (s.qualityLimitationReason === "bandwidth" || s.qualityLimitationReason === "cpu") limit = s.qualityLimitationReason;
    });
    const now = performance.now();
    const last = this.lastSent.get(name);
    this.lastSent.set(name, { at: now, bytes });
    return { width, height, fps, kbps: last && now > last.at ? Math.round(((bytes - last.bytes) * 8) / (now - last.at)) : null, limit };
  }

  async shareHealth(name: VoiceTrackKind): Promise<ShareHealth | null> {
    const sender = this.sent.get(name)?.sender;
    if (!sender) return null;
    const report = await sender.getStats();
    const out: ShareHealth = { fps: null, sourceFps: null, height: null, limit: null, availableKbps: null };
    let pairId = null as string | null;
    const pairs = new Map<string, number>();
    report.forEach((s: Record<string, unknown>) => {
      if (s.type === "outbound-rtp" && s.kind === "video") {
        if (typeof s.frameHeight === "number" && s.frameHeight > (out.height ?? 0)) {
          out.height = s.frameHeight;
          out.fps = typeof s.framesPerSecond === "number" ? s.framesPerSecond : out.fps;
        } else if (out.fps === null && typeof s.framesPerSecond === "number") out.fps = s.framesPerSecond;
        if (s.qualityLimitationReason === "bandwidth" || s.qualityLimitationReason === "cpu") out.limit = s.qualityLimitationReason;
      } else if (s.type === "media-source" && s.kind === "video" && typeof s.framesPerSecond === "number") out.sourceFps = s.framesPerSecond;
      else if (s.type === "transport" && typeof s.selectedCandidatePairId === "string") pairId = s.selectedCandidatePairId;
      else if (s.type === "candidate-pair" && typeof s.id === "string" && typeof s.availableOutgoingBitrate === "number" && (s.nominated || s.state === "succeeded")) {
        pairs.set(s.id, s.availableOutgoingBitrate);
      }
    });
    const bps = (pairId !== null ? pairs.get(pairId) : undefined) ?? (pairs.size > 0 ? Math.max(...pairs.values()) : undefined);
    if (bps !== undefined) out.availableKbps = Math.round(bps / 1000);
    return out;
  }

  async audioPackets(key: TrackKey): Promise<number | null> {
    const receiver = this.received.get(key)?.receiver;
    if (!receiver) return null;
    const report = await receiver.getStats();
    let packets = null as number | null;
    report.forEach((s: Record<string, unknown>) => {
      if (s.type === "inbound-rtp" && s.kind === "audio" && typeof s.packetsReceived === "number") packets = (packets ?? 0) + s.packetsReceived;
    });
    return packets;
  }

  async stats(): Promise<ConnectionStats> {
    const out: ConnectionStats = { rttMs: null, lossPct: null, sendKbps: null, receiveKbps: null };
    if (!this.pc) return out;
    const report = await this.pc.getStats();
    let sent = 0;
    let received = 0;
    let lost = 0;
    let packets = 0;
    report.forEach((s: Record<string, unknown>) => {
      if (s.type === "candidate-pair" && s.nominated && typeof s.currentRoundTripTime === "number") out.rttMs = Math.round(s.currentRoundTripTime * 1000);
      if (s.type === "outbound-rtp" && typeof s.bytesSent === "number") sent += s.bytesSent;
      if (s.type === "inbound-rtp") {
        if (typeof s.bytesReceived === "number") received += s.bytesReceived;
        if (typeof s.packetsLost === "number") lost += s.packetsLost;
        if (typeof s.packetsReceived === "number") packets += s.packetsReceived;
      }
    });
    const now = performance.now();
    if (this.lastBytes.at > 0) {
      const secs = (now - this.lastBytes.at) / 1000;
      out.sendKbps = Math.round(((sent - this.lastBytes.sent) * 8) / 1000 / secs);
      out.receiveKbps = Math.round(((received - this.lastBytes.received) * 8) / 1000 / secs);
    }
    this.lastBytes = { at: now, sent, received };
    out.lossPct = packets + lost > 0 ? Math.round((lost / (packets + lost)) * 1000) / 10 : 0;
    return out;
  }

  close(): void {
    for (const key of this.received.keys()) this.events.onTrack(key, null);
    this.received.clear();
    this.sent.clear();
    this.pc?.close();
    this.pc = null;
  }

  private require(): RTCPeerConnection {
    if (!this.pc) throw new Error("Not connected");
    return this.pc;
  }
}
