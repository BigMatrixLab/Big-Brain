"use client";

import type { VoiceJoinResult, VoiceRoomMode, VoiceTrackKind } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { tuneOpus } from "./media";
import { trackKey, type ConnectionStats, type MediaTransport, type OutgoingTrack, type Rid, type TrackKey, type TransportEvents, type WantedTrack } from "./transport";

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

  private run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task, task);
    this.queue = next.catch(() => undefined);
    return next;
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
      for (const t of gone) t.direction = "inactive";
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const answer = await api.voice.closeTracks(this.roomId, this.session, gone.map((t) => t.mid as string), names, { type: "offer", sdp: offer.sdp ?? "" });
      if (answer) await pc.setRemoteDescription(answer);
    });
  }

  pull(tracks: WantedTrack[]): Promise<void> {
    return this.run(async () => {
      const pc = this.require();
      const result = await api.voice.pull(this.roomId, this.session, tracks);
      if (result.offer) {
        await pc.setRemoteDescription(result.offer);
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
      for (const t of gone) t.direction = "inactive";
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      const answer = await api.voice.closeTracks(this.roomId, this.session, gone.map((t) => t.mid as string), [], { type: "offer", sdp: offer.sdp ?? "" });
      if (answer) await pc.setRemoteDescription(answer);
    });
  }

  setLayer(key: TrackKey, rid: Rid): Promise<void> {
    const mid = this.received.get(key)?.mid;
    if (!mid) return Promise.resolve();
    return this.run(() => api.voice.setLayer(this.roomId, this.session, mid, rid));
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
