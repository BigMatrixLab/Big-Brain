"use client";

import { keepCallAlive, micNeedsRecovery, setCallAudioSession, waitForMic } from "./background";
import type { VoiceChatMessage, VoiceJoinResult, VoiceRoomEvent, VoiceRoomState, VoiceShareMode, VoiceTrackKind } from "@big-brain/types";
import type { VoiceRoomConnection } from "@big-brain/api-client/modules/voice";
import { ApiError } from "@big-brain/api-client";
import { LEFT_CLOSE_CODE } from "@big-brain/shared";
import { api } from "@/shared/api/client";
import { deviceId as localDeviceId, deviceKind } from "./device";
import { CAMERA_LAYERS, LevelMeter, ShareGovernor, getCamera, getMic, getScreen, screenDegradation, screenLayers, shareConstraints, shareHeight, type ShareResolution } from "./media";
import { MockTransport } from "./mock-transport";
import { Playback } from "./playback";
import { dropFromPresence } from "./presence";
import { clearResume, saveResume } from "./resume";
import { closeOrbPip, enterPip, openOrbPip, pickPipTrack } from "./pip";
import { holdScreenAwake, isTouchDevice } from "./wake-lock";
import { diffPlans, myDevice, planTracks, type PlannedTrack } from "./plan";
import { clipSoundId, parseClipSoundId, shouldSkipClip } from "./clip-sound";
import { getPrefs, subscribePrefs, volumeFor } from "./prefs";
import { RtcTransport } from "./rtc-transport";
import { audioContext, playJoin, playLeave, playSound } from "./sounds";
import { trackKey, type ConnectionStats, type MediaTransport, type TrackKey } from "./transport";

/*
 * The voice engine: one per tab, alive across page changes (the dock stays on
 * every page). It joins a room, publishes the microphone (and camera or a
 * stream), pulls what planTracks says, plays sound per person, detects speaking,
 * keeps the room socket open and reconnects. React reads it through
 * voice-provider.tsx (useSyncExternalStore).
 */

export type VoicePhase = "idle" | "joining" | "connected" | "reconnecting";

export interface VoiceSnapshot {
  phase: VoicePhase;
  roomId: string | null;
  room: VoiceRoomState | null;
  deviceId: string;
  error: string | null;
  /** One line after moderation or a dropped call ("Farhan Mahmud muted you for the room."). */
  notice: string | null;
  muted: boolean;
  deafened: boolean;
  camera: MediaStream | null;
  screen: MediaStream | null;
  sharing: { mode: VoiceShareMode; audio: boolean } | null;
  /** The share quality the sharer picked (More, Share quality); kept for the next share in this call. */
  shareRes: ShareResolution;
  /** The share dropped to 720p by itself because the connection could not carry the quality picked (ShareGovernor). */
  shareLowered: boolean;
  talking: boolean;
  remote: Record<TrackKey, MediaStreamTrack>;
  watching: string[];
  focusCamera: string | null;
  joinedAt: number | null;
}

const IDLE: Omit<VoiceSnapshot, "deviceId"> = {
  phase: "idle",
  roomId: null,
  room: null,
  error: null,
  notice: null,
  muted: false,
  deafened: false,
  camera: null,
  screen: null,
  sharing: null,
  shareRes: "auto",
  shareLowered: false,
  talking: false,
  remote: {},
  watching: [],
  focusCamera: null,
  joinedAt: null,
};

/** A clip to play here, from the "sound" event. `mine`: this device pressed it. */
export interface ClipPlay {
  clipId: string;
  byName: string;
  mine: boolean;
}

const HANGOVER_MS = 400;
/** A media connection stuck at "disconnected" this long gets a fresh one, instead of waiting for "failed" (about 30 s). */
const LOST_MEDIA_MS = 8_000;
/** How often pulled sound is checked for packets. A pulled microphone sends a packet at least every 400 ms, even muted. */
const AUDIO_CHECK_MS = 2_000;
/** No packet on a pulled sound track this long: pull it again (8 s, then 16, 32, 64 s while it stays silent). */
const AUDIO_SILENT_MS = 8_000;

interface AudioWatch {
  packets: number;
  /** When the packet count last moved, or the track was last pulled again. */
  at: number;
  repulls: number;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const isHidden = () => typeof document !== "undefined" && document.visibilityState === "hidden";
/** How long a phone gets to hand the microphone back by itself after the page returns. */
const MIC_RETURN_WAIT_MS = 1500;

/** The notice when the microphone could not be opened again during a call. */
export function micLostNotice(e: unknown): string {
  if (e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError")) return "The microphone is blocked for Big Brain. Allow it in your browser, then tap Unmute.";
  return "Your microphone stopped. Tap Unmute to turn it back on.";
}

export function joinErrorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  if (e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError")) return "Allow the microphone for Big Brain in your browser, then join again.";
  if (e instanceof DOMException && e.name === "NotFoundError") return "No microphone was found. Plug one in, then join again.";
  return "Could not join the room. Check your connection and try again.";
}

export class VoiceEngine {
  private snap: VoiceSnapshot = { ...IDLE, deviceId: "" };
  private readonly listeners = new Set<() => void>();
  private transport: MediaTransport | null = null;
  private socket: VoiceRoomConnection | null = null;
  private readonly playback = new Playback();
  private plan = new Map<TrackKey, PlannedTrack>();
  private mic: MediaStreamTrack | null = null;
  private stopBackground: (() => void) | undefined;
  private releaseScreen: (() => void) | undefined;
  private meter: LevelMeter | null = null;
  private meterTimer: ReturnType<typeof setInterval> | undefined;
  private lastLoud = 0;
  private lastSpeakSent = 0;
  private userId = "";
  private joined: VoiceJoinResult | null = null;
  private rejoins = 0;
  private reconnectRun: Promise<void> | null = null;
  private lostTimer: ReturnType<typeof setTimeout> | undefined;
  private audioTimer: ReturnType<typeof setInterval> | undefined;
  private checkingAudio = false;
  private readonly audioSeen = new Map<TrackKey, AudioWatch>();
  private recoveringMic = false;
  /** The microphone is gone and could not be opened again yet: retried on return to the page, a tap, or Unmute. */
  private micLost = false;
  /** A microphone track is published on the current connection (a new one can then be swapped in place). */
  private micSent = false;
  private governor: ShareGovernor | null = null;
  private shareTimer: ReturnType<typeof setInterval> | undefined;
  private governing = false;
  private peopleBefore = new Set<string>();
  private readonly clipListeners = new Set<(play: ClipPlay) => void>();

  constructor() {
    subscribePrefs(() => this.applyPrefs());
  }

  // ---------- Store ----------

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): VoiceSnapshot => this.snap;

  private set(patch: Partial<VoiceSnapshot>): void {
    this.snap = { ...this.snap, ...patch };
    for (const l of this.listeners) l();
    // Out of the call: its chat is gone for this browser too.
    if (patch.phase === "idle" && this.chat.length > 0) this.setChat([]);
  }

  // ---------- Voice channel chat (a store of its own, so messages do not re-render the stage, nor speaking the chat) ----------

  private chat: VoiceChatMessage[] = [];
  private readonly chatListeners = new Set<() => void>();

  subscribeChat = (listener: () => void): (() => void) => {
    this.chatListeners.add(listener);
    return () => this.chatListeners.delete(listener);
  };

  getChat = (): VoiceChatMessage[] => this.chat;

  private setChat(next: VoiceChatMessage[]): void {
    this.chat = next;
    for (const l of this.chatListeners) l();
  }

  /** Posts in the voice channel's chat. False while the room socket is not connected. */
  sendChat(text: string): boolean {
    const clean = text.trim();
    if (!clean || !this.socket || this.snap.phase !== "connected") return false;
    this.send({ type: "chat", text: clean.slice(0, 500) });
    return true;
  }

  private send(message: Parameters<VoiceRoomConnection["send"]>[0]): void {
    this.socket?.send(message);
  }

  // ---------- Join and leave ----------

  async join(roomId: string, userId: string, options: { camera?: boolean; muted?: boolean } = {}): Promise<boolean> {
    if (this.snap.roomId && this.snap.roomId !== roomId) await this.leave();
    if (this.snap.roomId === roomId && this.snap.phase !== "idle") return true;
    this.userId = userId;
    const prefs = getPrefs();
    this.set({ ...IDLE, phase: "joining", roomId, deviceId: localDeviceId(), muted: options.muted ?? prefs.joinMuted });
    // Before the microphone opens, so the system sets up one play-and-record session for the whole call.
    setCallAudioSession(true);
    audioContext();
    try {
      try {
        this.useMic(await getMic(prefs, "voice"));
      } catch (e) {
        // Join listen-only when the microphone is missing; say why.
        this.mic = null;
        this.set({ muted: true, notice: joinErrorMessage(e) });
      }
      await this.connect(roomId);
      this.stopBackground?.();
      this.releaseScreen?.();
      this.releaseScreen = holdScreenAwake();
      this.stopBackground = keepCallAlive({
        title: "In a call",
        onReturn: () => {
          // Back in the app: the floating orb is not needed while the page is on screen.
          void closeOrbPip();
          void this.micOnReturn();
          this.playback.revive();
          this.cameBack();
        },
        onHide: () => this.pageHidden(),
        onToggleMic: () => this.setMuted(!this.snap.muted),
        onHangUp: () => void this.leave(),
        // Leaving the tab with a share on screen floats it, as Meet and Discord do. On a phone, with no share, the
        // call orb floats instead, which also keeps the microphone going on Android.
        onEnterPip: () => void enterPip(pickPipTrack(this.snap), isTouchDevice()),
      });
      saveResume({ roomId, muted: this.snap.muted, leftAt: null });
      if (options.camera) await this.setCamera(true);
      if (getPrefs().joinSounds) playJoin();
      return true;
    } catch (e) {
      this.teardown();
      setCallAudioSession(false);
      this.set({ ...IDLE, deviceId: this.snap.deviceId, error: joinErrorMessage(e) });
      return false;
    }
  }

  /** Admits this device, starts media and opens the room socket. Used by join and by reconnect. */
  private async connect(roomId: string): Promise<void> {
    const prefs = getPrefs();
    const join = await api.voice.join(roomId, { deviceId: this.snap.deviceId, kind: deviceKind(), muted: this.snap.muted, status: "online" });
    this.joined = join;
    const events = { onTrack: (key: TrackKey, track: MediaStreamTrack | null) => this.onTrack(key, track), onState: (s: "ok" | "lost" | "failed") => this.onMediaState(s) };
    this.transport = api.mode === "mock" ? new MockTransport(events) : new RtcTransport(events);
    await this.transport.start(join, join.room.mode);
    if (this.mic && join.room.mode === "music") {
      this.mic.stop();
      this.useMic(await getMic(prefs, "music"));
    }
    // A microphone that died while we were away (a reconnect, a sleeping laptop) is replaced before it is published.
    if (this.mic && this.mic.readyState === "ended") {
      try {
        this.useMic(await getMic(prefs, join.room.mode));
        this.micLost = false;
      } catch (e) {
        this.mic = null;
        this.micLost = true;
        this.set({ muted: true, notice: micLostNotice(e) });
      }
    }
    const outgoing = [
      ...(this.mic ? [{ name: "mic" as const, track: this.mic }] : []),
      ...(this.snap.camera?.getVideoTracks()[0] ? [{ name: "camera" as const, track: this.snap.camera.getVideoTracks()[0] as MediaStreamTrack, encodings: CAMERA_LAYERS }] : []),
    ];
    if (outgoing.length > 0) await this.transport.publish(outgoing);
    this.micSent = !!this.mic;
    this.startMeter();
    this.plan = new Map();
    this.peopleBefore = new Set(join.room.people.map((p) => p.id));
    this.set({ room: join.room, joinedAt: this.snap.joinedAt ?? Date.now() });
    this.socket = api.voice.connectRoom(roomId, join.deviceId, join.socketToken, {
      onEvent: (event) => this.onEvent(event),
      onStatus: (status) => {
        if (status === "open") {
          this.rejoins = 0;
          this.set({ phase: "connected" });
          this.send({ type: "state", muted: this.snap.muted, deafened: this.snap.deafened, camera: !!this.snap.camera, sharing: this.snap.sharing });
          this.send({ type: "away", away: typeof document !== "undefined" && document.visibilityState === "hidden" });
        } else if (status === "lost") this.set({ phase: "reconnecting" });
        else void this.reconnect();
      },
    });
    this.reconcile();
    this.applyPrefs();
    this.audioTimer = setInterval(() => void this.checkAudio(), AUDIO_CHECK_MS);
  }

  async leave(everywhere = false): Promise<void> {
    const roomId = this.snap.roomId;
    const deviceId = this.snap.deviceId;
    if (!roomId) return;
    // Tell the room first and say "left on purpose" on the socket too: whichever arrives first removes this device
    // at once. The old order closed the socket first, which only started the 30 second reconnect grace.
    clearResume();
    this.releaseScreen?.();
    this.releaseScreen = undefined;
    const told = this.tellRoom(roomId, deviceId, everywhere);
    this.teardown(true);
    this.stopLocal();
    this.set({ ...IDLE, deviceId });
    // The lists on screen drop this person now; the room's own push confirms it a moment later.
    if (this.userId) dropFromPresence(roomId, this.userId, everywhere);
    if (getPrefs().joinSounds) playLeave();
    await told;
  }

  /** The leave request, tried twice: one failed request must not leave the person listed in the room. */
  private async tellRoom(roomId: string, deviceId: string, everywhere: boolean): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await api.voice.leave(roomId, deviceId, everywhere);
        return;
      } catch {
        await sleep(400);
      }
    }
  }

  /**
   * The page went to the background (a phone app switch, a locked screen). The call stays: tell the room, so the
   * server keeps this device through the pause (a phone's timers stop, so its heartbeat does too), and note the room
   * in case the page is reloaded.
   */
  private pageHidden(): void {
    this.markAway();
    this.send({ type: "away", away: true });
    // A phone: float the call orb if the browser lets us now (Chrome's own "enterpictureinpicture" may also ask).
    if (isTouchDevice() && !this.snap.screen && this.snap.watching.length === 0) void openOrbPip();
  }

  /** Note the room for this tab, without leaving it. A reload of the page then rejoins. */
  markAway(): void {
    const roomId = this.snap.roomId;
    if (!roomId || this.snap.phase === "idle") return;
    saveResume({ roomId, muted: this.snap.muted, leftAt: Date.now() });
  }

  /** The page is visible again: it is still our call. Reconnect now if the background cut the connection. */
  private cameBack(): void {
    const roomId = this.snap.roomId;
    if (!roomId || this.snap.phase === "idle") return;
    saveResume({ roomId, muted: this.snap.muted, leftAt: null });
    this.send({ type: "away", away: false });
    if (this.snap.phase === "connected" && this.socket && this.transport) return;
    if (this.reconnectRun) return;
    this.rejoins = 0;
    void this.reconnect();
  }

  /** The tab is closing or going away: leave in a request that outlives the page. */
  leaveOnUnload(): void {
    const roomId = this.snap.roomId;
    if (!roomId || this.snap.phase === "idle") return;
    // Remember the room: if this page comes straight back (a reload we did not ask for), the app rejoins.
    saveResume({ roomId, muted: this.snap.muted, leftAt: Date.now() });
    api.voice.leaveOnUnload(roomId, this.snap.deviceId);
  }

  /**
   * Joins again after the socket was refused or media failed: new session, same local tracks. One run at a time:
   * the socket closing and the media failing together used to start two, and the second tore down the first's
   * half-built connection (no sound until a reload).
   */
  private reconnect(): Promise<void> {
    this.reconnectRun ??= this.runReconnect().finally(() => {
      this.reconnectRun = null;
    });
    return this.reconnectRun;
  }

  private async runReconnect(): Promise<void> {
    for (;;) {
      const roomId = this.snap.roomId;
      if (!roomId) return;
      if (this.rejoins >= 5) {
        this.teardown();
        this.stopLocal();
        this.set({ ...IDLE, deviceId: this.snap.deviceId, notice: "You were disconnected. Join the room again." });
        return;
      }
      this.rejoins++;
      this.set({ phase: "reconnecting" });
      this.teardown();
      await sleep(Math.min(8000, 1000 * 2 ** (this.rejoins - 1)));
      // Left (or moved) while waiting: nothing to come back to.
      if (this.snap.roomId !== roomId || this.transport) return;
      try {
        await this.connect(roomId);
        if (this.snap.screen) await this.publishScreen();
        return;
      } catch {
        // Try again, after a longer wait.
      }
    }
  }

  private teardown(left = false): void {
    this.stopBackground?.();
    this.stopBackground = undefined;
    this.socket?.close(left ? LEFT_CLOSE_CODE : undefined);
    this.socket = null;
    this.transport?.close();
    this.transport = null;
    this.micSent = false;
    this.playback.clear();
    this.plan = new Map();
    this.retries.clear();
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    if (this.lostTimer) clearTimeout(this.lostTimer);
    this.lostTimer = undefined;
    if (this.audioTimer) clearInterval(this.audioTimer);
    this.audioTimer = undefined;
    this.audioSeen.clear();
    if (this.meterTimer) clearInterval(this.meterTimer);
    this.meterTimer = undefined;
    this.meter?.close();
    this.meter = null;
  }

  private stopLocal(): void {
    this.releaseScreen?.();
    this.releaseScreen = undefined;
    this.stopGovernor();
    this.mic?.stop();
    this.mic = null;
    this.micLost = false;
    setCallAudioSession(false);
    for (const s of [this.snap.camera, this.snap.screen]) s?.getTracks().forEach((t) => t.stop());
  }

  /**
   * The microphone in use. If the browser ends it (unplugged, taken by another app, a driver reset), a new one
   * replaces it. Not while the page is hidden: a phone pauses (mutes) a hidden page's capture on purpose and hands it
   * back on return, and opening the microphone from the background fails or takes it from the paused capture. The
   * check then waits for the page to come back (micOnReturn).
   */
  private useMic(track: MediaStreamTrack): void {
    this.mic = track;
    track.addEventListener("ended", () => {
      if (this.mic !== track) return;
      if (isHidden()) this.micLost = true;
      else void this.recoverMic();
    });
    // The system or another app took the microphone: if it does not come back by itself, open it again.
    track.addEventListener("mute", () => {
      if (isHidden()) return;
      setTimeout(() => {
        if (this.mic === track && !isHidden() && micNeedsRecovery(track)) void this.recoverMic();
      }, 2000);
    });
  }

  /**
   * Back on the page: the phone usually un-pauses the microphone within a moment by itself. Open it again only if it
   * ended, or is still silent after that moment.
   */
  private async micOnReturn(): Promise<void> {
    const track = this.mic;
    if (!track) {
      if (this.micLost) void this.recoverMic();
      return;
    }
    if (!micNeedsRecovery(track)) return;
    if (await waitForMic(track, MIC_RETURN_WAIT_MS)) return;
    if (this.mic === track && !isHidden()) void this.recoverMic();
  }

  /** Opens the microphone again (the default one if the chosen one went away) and sends it in place of the old one. */
  private async recoverMic(): Promise<void> {
    const roomId = this.snap.roomId;
    if (!roomId || this.recoveringMic) return;
    // From the background this fails on phones; it is tried again when the page is back.
    if (isHidden()) {
      this.micLost = true;
      return;
    }
    this.recoveringMic = true;
    try {
      const mode = this.snap.room?.mode ?? "voice";
      const prefs = getPrefs();
      let track: MediaStreamTrack;
      try {
        track = await getMic(prefs, mode);
      } catch {
        track = await getMic({ ...prefs, micId: "" }, mode);
      }
      if (this.snap.roomId !== roomId) {
        track.stop();
        return;
      }
      this.mic?.stop();
      this.useMic(track);
      this.micLost = false;
      this.applyMic();
      // Swapped in place if one was sent; published now if the call started without a microphone.
      if (this.transport && this.micSent) await this.transport.replace("mic", track);
      else if (this.transport) {
        await this.transport.publish([{ name: "mic", track }]);
        this.micSent = true;
      }
      if (this.transport) this.startMeter();
    } catch (e) {
      // Say so, and show it: muted on screen and for the room, rather than looking live while nobody hears you.
      // Unmute (or the next return to the page) tries again.
      this.micLost = true;
      if (!this.snap.muted) {
        this.set({ muted: true });
        this.applyMic();
        this.send({ type: "state", muted: true, deafened: this.snap.deafened });
      }
      this.set({ notice: micLostNotice(e) });
    } finally {
      this.recoveringMic = false;
    }
  }

  // ---------- Room events ----------

  private onEvent(event: VoiceRoomEvent): void {
    switch (event.type) {
      case "room": {
        const mine = myDevice(event.room, this.snap.deviceId);
        if (!mine && this.snap.phase === "connected") return;
        const ids = new Set(event.room.people.map((p) => p.id));
        if (getPrefs().joinSounds && !this.snapSoundOff()) {
          if ([...ids].some((id) => !this.peopleBefore.has(id))) playJoin();
          else if ([...this.peopleBefore].some((id) => !ids.has(id))) playLeave();
        }
        this.peopleBefore = ids;
        const watching = this.snap.watching.filter((id) => event.room.devices.some((d) => d.deviceId === id && d.sharing));
        this.set({ room: event.room, watching, muted: mine?.muted ?? this.snap.muted });
        this.reconcile();
        this.applyMic();
        this.playback.relabel((key) => event.room.devices.find((d) => d.deviceId === key.split(":")[0])?.userId ?? "");
        this.applyPrefs();
        return;
      }
      case "speaking": {
        const room = this.snap.room;
        if (!room) return;
        this.set({ room: { ...room, devices: room.devices.map((d) => (d.deviceId === event.deviceId ? { ...d, speaking: event.speaking } : d)) } });
        return;
      }
      case "chat":
        if (!this.chat.some((m) => m.id === event.message.id)) this.setChat([...this.chat, event.message].slice(-200));
        return;
      case "chat_history":
        this.setChat(event.messages);
        return;
      case "sound": {
        const clipId = parseClipSoundId(event.soundId);
        const skip = shouldSkipClip({ soundboardOff: getPrefs().soundboardOff, soundOff: this.snapSoundOff() });
        if (skip) return;
        if (clipId) {
          const byName = this.snap.room?.people.find((p) => p.id === event.userId)?.name ?? "";
          for (const l of this.clipListeners) l({ clipId, byName, mine: event.deviceId === this.snap.deviceId });
        } else playSound(event.soundId);
        return;
      }
      case "moderated":
        if (event.action === "mute") {
          this.set({ muted: true, notice: `${event.byName} muted you for the room. You can unmute yourself.` });
          this.applyMic();
        } else if (event.action === "stop_share") {
          // The room already ended the share; end the capture here too, and stay in the call.
          if (this.snap.screen) {
            this.set({ notice: `${event.byName} stopped your screen share. You can share again.` });
            void this.stopLive();
          }
        } else if (event.action === "move" && event.toRoomId) {
          const to = event.toRoomId;
          this.set({ notice: `${event.byName} moved you to another room.` });
          void this.leave().then(() => this.join(to, this.userId));
        } else {
          this.teardown();
          this.stopLocal();
          this.set({ ...IDLE, deviceId: this.snap.deviceId, notice: `${event.byName} disconnected you from the room.` });
        }
        return;
      case "closed":
        // Dropped for a missed heartbeat while still here (the phone's timers stopped in the background): join again,
        // now if the page is visible, or when it comes back. The room closes this socket for good (code 4000).
        if (this.snap.phase !== "idle" && event.reason === "timeout") {
          this.socket?.close();
          this.socket = null;
          if (!isHidden()) {
            this.rejoins = 0;
            void this.reconnect();
          }
          return;
        }
        if (this.snap.phase !== "idle" && (event.reason === "disabled" || event.reason === "ended")) {
          this.teardown();
          this.stopLocal();
          this.set({ ...IDLE, deviceId: this.snap.deviceId, notice: event.reason === "ended" ? "This meeting has ended." : "This voice room was switched off." });
        }
        return;
      case "ending": {
        const minutes = Math.max(1, Math.round((Date.parse(event.at) - Date.now()) / 60_000));
        this.set({ notice: `This meeting ends in ${minutes} ${minutes === 1 ? "minute" : "minutes"}.` });
        return;
      }
    }
  }

  private onMediaState(state: "ok" | "lost" | "failed"): void {
    if (state !== "lost" && this.lostTimer) {
      clearTimeout(this.lostTimer);
      this.lostTimer = undefined;
    }
    if (state === "ok" && this.snap.phase === "reconnecting") this.set({ phase: "connected" });
    if (state === "lost") {
      this.set({ phase: "reconnecting" });
      // Usually back in a second or two by itself; if not, a fresh connection rather than half a minute of silence.
      const t = this.transport;
      this.lostTimer ??= setTimeout(() => {
        this.lostTimer = undefined;
        if (t && t === this.transport && this.snap.roomId) void this.reconnect();
      }, LOST_MEDIA_MS);
    }
    if (state === "failed") void this.reconnect();
  }

  /** True while this device's sound is on the person's other device, or deafened. */
  private snapSoundOff(): boolean {
    return this.snap.deafened || !!myDevice(this.snap.room, this.snap.deviceId)?.soundElsewhere;
  }

  // ---------- Tracks ----------

  private reconcile(): void {
    const room = this.snap.room;
    if (!room || !this.transport) return;
    const next = planTracks(room, {
      myDeviceId: this.snap.deviceId,
      myUserId: this.userId,
      soundElsewhere: !!myDevice(room, this.snap.deviceId)?.soundElsewhere,
      mutedForMe: new Set(getPrefs().mutedForMe),
      watching: this.snap.watching,
      focusCamera: this.snap.focusCamera,
    });
    const { pull, drop, layer } = diffPlans(this.plan, next);
    this.plan = next;
    const t = this.transport;
    if (drop.length > 0) void t.drop(drop).catch(() => undefined);
    if (pull.length > 0) {
      const done = () => this.retryMissing(t, pull);
      void t.pull(pull).then(done, done);
    }
    for (const l of layer) void t.setLayer(l.key, l.rid).catch(() => undefined);
  }

  private retries = new Map<TrackKey, number>();
  private retryTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * A pull that came back without its track (the SFU had not got the publication yet, or the exchange failed)
   * leaves a person silent, or "Loading the share" up, for good unless it is asked for again: forget it in the plan
   * and try again, after 1 s, 2 s, 3 s and so on up to every 10 s, for as long as the track is wanted. Microphones
   * too: they were never retried, so one failed pull meant someone stayed silent until a reload.
   */
  private retryMissing(t: MediaTransport, asked: PlannedTrack[]): void {
    if (t !== this.transport) return;
    let wait = 0;
    for (const a of asked) {
      const key = trackKey(a.deviceId, a.name);
      if (this.snap.remote[key] || !this.plan.has(key)) {
        this.retries.delete(key);
        continue;
      }
      const n = (this.retries.get(key) ?? 0) + 1;
      this.retries.set(key, n);
      this.plan.delete(key);
      const delay = Math.min(10_000, 1000 * n);
      wait = wait === 0 ? delay : Math.min(wait, delay);
    }
    if (wait > 0 && !this.retryTimer) {
      this.retryTimer = setTimeout(() => {
        this.retryTimer = undefined;
        this.reconcile();
      }, wait);
    }
  }

  /**
   * The silent-track check: a pulled microphone (or share sound) that has received no packet for 8 seconds is
   * pulled again, as the media path behind it broke (the SFU or the sender reconnected). A pulled microphone sends
   * at least one packet every 400 ms even while muted, so silence here is never just someone being quiet.
   */
  private async checkAudio(): Promise<void> {
    const t = this.transport;
    if (!t || this.checkingAudio || this.snap.phase !== "connected") return;
    this.checkingAudio = true;
    try {
      const now = Date.now();
      const keys = Object.keys(this.snap.remote).filter((k) => k.endsWith(":mic") || k.endsWith(":screen_audio"));
      // Forget tracks no longer wanted; one being pulled again keeps its count, so the waits grow.
      for (const key of [...this.audioSeen.keys()]) if (!keys.includes(key) && !this.plan.has(key)) this.audioSeen.delete(key);
      for (const key of keys) {
        const packets = await t.audioPackets(key).catch(() => null);
        if (t !== this.transport) return;
        if (packets === null) continue;
        const seen = this.audioSeen.get(key);
        if (!seen) {
          this.audioSeen.set(key, { packets, at: now, repulls: 0 });
          continue;
        }
        if (packets !== seen.packets) {
          // Packets flowing again (not just the first reading after a new pull): the track is healthy.
          if (seen.packets >= 0 && packets > seen.packets) seen.repulls = 0;
          seen.packets = packets;
          seen.at = now;
          continue;
        }
        if (now - seen.at < AUDIO_SILENT_MS * 2 ** Math.min(seen.repulls, 3)) continue;
        seen.repulls++;
        seen.at = now;
        seen.packets = -1;
        this.repull(key);
      }
    } finally {
      this.checkingAudio = false;
    }
  }

  /** Drops one pulled track and pulls it again, on the same connection. */
  private repull(key: TrackKey): void {
    const t = this.transport;
    if (!t || !this.plan.has(key)) return;
    this.plan.delete(key);
    void t.drop([key]).catch(() => undefined);
    this.reconcile();
  }

  private onTrack(key: TrackKey, track: MediaStreamTrack | null): void {
    const remote = { ...this.snap.remote };
    const [deviceId, name] = key.split(":") as [string, VoiceTrackKind];
    if (track) remote[key] = track;
    else delete remote[key];
    if (track && (name === "mic" || name === "screen_audio")) {
      const userId = this.snap.room?.devices.find((d) => d.deviceId === deviceId)?.userId ?? "";
      this.playback.add(key, track, userId, this.gainFor(userId));
    } else if (!track) this.playback.remove(key);
    this.set({ remote });
  }

  private gainFor(userId: string): number {
    if (this.snapSoundOff()) return 0;
    const prefs = getPrefs();
    return prefs.mutedForMe.includes(userId) ? 0 : (volumeFor(prefs, userId) / 100) * (Math.min(100, Math.max(0, prefs.callVolume)) / 100);
  }

  private applyPrefs(): void {
    this.playback.apply((userId) => this.gainFor(userId));
    void this.playback.setSink(getPrefs().speakerId);
    this.applyMic();
  }

  // ---------- Microphone and speaking ----------

  /** The microphone's level right now, 0 to 100 (0 with no microphone). For the minimized bubble's wave. */
  micLevel(): number {
    return this.meter && this.mic?.enabled ? this.meter.level() : 0;
  }

  /** The microphone's audio node (the level meter's analyser), for views that analyse the voice (the bubble's orb). */
  micNode(): AudioNode | null {
    return this.meter?.node ?? null;
  }

  private applyMic(): void {
    if (!this.mic) return;
    const elsewhere = !!myDevice(this.snap.room, this.snap.deviceId)?.soundElsewhere;
    this.mic.enabled = !this.snap.muted && !this.snap.deafened && !elsewhere;
  }

  private startMeter(): void {
    if (this.meterTimer) clearInterval(this.meterTimer);
    this.meterTimer = undefined;
    this.meter?.close();
    this.meter = null;
    const ctx = audioContext();
    if (!this.mic || !ctx) return;
    this.meter = new LevelMeter(this.mic, ctx);
    this.meterTimer = setInterval(() => this.tick(), 100);
  }

  private tick(): void {
    if (!this.meter || !this.mic) return;
    const prefs = getPrefs();
    const now = Date.now();
    if (this.mic.enabled && this.meter.level() >= prefs.sensitivity) this.lastLoud = now;
    const talking = this.mic.enabled && now - this.lastLoud < HANGOVER_MS;
    if (talking !== this.snap.talking && now - this.lastSpeakSent >= 250) {
      this.lastSpeakSent = now;
      this.set({ talking });
      this.send({ type: "speaking", speaking: talking });
    }
  }

  // ---------- Controls ----------

  /** On a stage, only speakers may talk. */
  canTalk(): boolean {
    const room = this.snap.room;
    return !room?.stage || room.speakerIds.includes(this.userId);
  }

  /** Raise or lower your hand in a voice channel. */
  setHand(raised: boolean): void {
    this.send({ type: "hand", raised });
  }

  setMuted(muted: boolean): void {
    if (!this.snap.roomId) return;
    if (!muted && !this.canTalk()) {
      this.set({ notice: "The stage is on: only speakers can talk. Raise your hand to ask to speak." });
      return;
    }
    const deafened = muted ? this.snap.deafened : false;
    this.set({ muted, deafened });
    this.applyPrefs();
    this.send({ type: "state", muted, deafened });
    // Unmuting with no working microphone (it stopped, or the call was joined without one): open it now. This runs
    // inside the tap, which is when a phone allows it most readily.
    if (!muted && (this.micLost || !this.mic || this.mic.readyState === "ended")) void this.recoverMic();
  }

  setDeafened(deafened: boolean): void {
    if (!this.snap.roomId) return;
    this.set({ deafened, muted: deafened ? true : this.snap.muted || !this.canTalk() });
    this.applyPrefs();
    this.send({ type: "state", deafened, muted: this.snap.muted });
  }

  /** "Unmute here": the sound comes back to this device and the person's other devices go quiet. */
  takeSound(): void {
    this.send({ type: "take_sound" });
  }

  playSoundboard(id: string): void {
    this.send({ type: "sound", soundId: id as "chime" });
  }

  /** A clip from the library, through the same event and the same 3 second limit (server side) as a built-in sound. */
  playClip(clipId: string): void {
    this.send({ type: "sound", soundId: clipSoundId(clipId) });
  }

  /** Clips to play for this viewer: already past Clear Clutter and deafen. The floating player listens here. */
  onClip = (listener: (play: ClipPlay) => void): (() => void) => {
    this.clipListeners.add(listener);
    return () => this.clipListeners.delete(listener);
  };

  async setCamera(on: boolean): Promise<void> {
    if (on === !!this.snap.camera) return;
    if (on) {
      const track = await getCamera(getPrefs());
      this.set({ camera: new MediaStream([track]) });
      try {
        await this.transport?.publish([{ name: "camera", track, encodings: CAMERA_LAYERS }]);
      } catch (e) {
        // As for a share: a fresh connection publishes the camera with everything else.
        console.warn("Camera needed a fresh connection", e);
        await this.freshSession();
      }
    } else {
      this.snap.camera?.getTracks().forEach((t) => t.stop());
      this.set({ camera: null });
      await this.transport?.unpublish(["camera"]);
    }
    this.send({ type: "state", camera: on });
  }

  /**
   * Shares a screen, window or tab: the browser's own picker opens straight away. Starts as sharp text; a failed
   * start is undone completely, so nobody sees a share that is not there. Cancelling the picker throws
   * NotAllowedError, which callers ignore.
   */
  async goLive(mode: VoiceShareMode = "detail"): Promise<void> {
    if (this.snap.screen) await this.stopLive();
    const capture = await getScreen(mode, this.snap.shareRes);
    const stream = new MediaStream([capture.video, ...(capture.audio ? [capture.audio] : [])]);
    // The browser's own "Stop sharing" bar ends the tracks; either one ending ends the share.
    for (const t of stream.getTracks()) t.addEventListener("ended", () => void this.stopLive(stream));
    this.set({ screen: stream, sharing: { mode, audio: !!capture.audio } });
    try {
      try {
        await this.publishScreen();
      } catch (e) {
        // The connection could not take the share (the browser refused its next offer, or it and the SFU fell out
        // of step). A fresh connection to the room carries the microphone, camera and this share again; the call
        // goes quiet for a moment. Only a missing room is final.
        if (!this.snap.roomId) throw e;
        console.warn("Share needed a fresh connection", e);
        await this.freshSession();
      }
      this.send({ type: "state", sharing: this.snap.sharing });
      this.startGovernor();
    } catch (e) {
      await this.stopLive(stream);
      throw e;
    }
  }

  // ---------- Automatic share quality ----------

  /** Watches the share going out, once a second, and drops it to 720p (or back to the pick) when ShareGovernor says. */
  private startGovernor(): void {
    this.stopGovernor();
    this.governor = new ShareGovernor(this.snap.shareRes, Date.now());
    this.shareTimer = setInterval(() => void this.governShare(), 1000);
  }

  private stopGovernor(): void {
    if (this.shareTimer) clearInterval(this.shareTimer);
    this.shareTimer = undefined;
    this.governor = null;
    if (this.snap.shareLowered) this.set({ shareLowered: false });
  }

  private async governShare(): Promise<void> {
    const g = this.governor;
    const t = this.transport;
    const video = this.snap.screen?.getVideoTracks()[0];
    const sharing = this.snap.sharing;
    if (!g || !t || !video || !sharing || this.governing || this.snap.phase !== "connected") return;
    this.governing = true;
    try {
      const health = await t.shareHealth("screen").catch(() => null);
      if (!health || g !== this.governor || t !== this.transport) return;
      if (!g.next(health, sharing.mode, Date.now())) return;
      await this.applyShareSize(video, sharing.mode, g.effective);
      this.set({ shareLowered: g.isLowered });
    } finally {
      this.governing = false;
    }
  }

  /** The share's quality right now: the pick, or 720p while the governor has lowered it. */
  private shareNow(): ShareResolution {
    return this.governor?.effective ?? this.snap.shareRes;
  }

  /**
   * Resizes the running share's capture and retunes its bitrate to match. The frame rate stays what the mode asks
   * (30 or 60 fps): only the picture size changes.
   */
  private async applyShareSize(video: MediaStreamTrack, mode: VoiceShareMode, res: ShareResolution): Promise<void> {
    await video.applyConstraints(shareConstraints(res, mode)).catch(() => undefined);
    const height = Math.min(video.getSettings().height ?? shareHeight(res), shareHeight(res));
    await this.transport?.tune("screen", screenLayers(mode, height), screenDegradation(mode)).catch(() => undefined);
  }

  /** A new media connection to the room right away (same local tracks, the share too), keeping the call. */
  private async freshSession(): Promise<void> {
    const roomId = this.snap.roomId;
    if (!roomId) throw new Error("Not in a room");
    this.teardown();
    await this.connect(roomId);
    if (this.snap.screen) await this.publishScreen();
  }

  private async publishScreen(): Promise<void> {
    const video = this.snap.screen?.getVideoTracks()[0];
    const sound = this.snap.screen?.getAudioTracks()[0];
    if (!video || !this.snap.sharing || !this.transport) return;
    const mode = this.snap.sharing.mode;
    const s = video.getSettings();
    const layers = screenLayers(mode, s.height ?? 1080);
    await this.transport.publish([{ name: "screen", track: video, encodings: layers }, ...(sound ? [{ name: "screen_audio" as const, track: sound }] : [])]);
    await this.transport.tune("screen", layers, screenDegradation(mode)).catch(() => undefined);
  }

  /** Sharp text (1080p, keeps its resolution) or smooth motion (keeps its frames), on the share already running. */
  async setShareMode(mode: VoiceShareMode): Promise<void> {
    const video = this.snap.screen?.getVideoTracks()[0];
    if (!video || !this.snap.sharing || this.snap.sharing.mode === mode) return;
    video.contentHint = mode === "detail" ? "detail" : "motion";
    this.set({ sharing: { ...this.snap.sharing, mode } });
    // Smooth motion captures at 60 fps, sharp text at 30; the size stays what it is now (the pick, or 720p if lowered).
    await this.applyShareSize(video, mode, this.shareNow());
    this.send({ type: "state", sharing: this.snap.sharing });
  }

  /**
   * Share quality: Auto (the screen's own size, up to 1440p) or 1080p, 720p, 480p, 360p. Applied to the share that
   * is running (the browser scales the capture, the layers follow its new size) and kept for the next share in this
   * call. A new pick starts the automatic quality afresh: Auto and 1080p may drop to 720p again if the link struggles.
   */
  async setShareResolution(res: ShareResolution): Promise<void> {
    this.set({ shareRes: res });
    const video = this.snap.screen?.getVideoTracks()[0];
    if (!video || !this.snap.sharing) return;
    const mode = this.snap.sharing.mode;
    this.startGovernor();
    await this.applyShareSize(video, mode, res);
  }
  /**
   * Ends the share. The room hears "not sharing" first, so the Live badge goes at once even if taking the track
   * off the SFU is slow or fails (the server also ends a share whose screen track closes). `only`: an `ended`
   * event from an older share does nothing to a newer one.
   */
  async stopLive(only?: MediaStream): Promise<void> {
    const screen = this.snap.screen;
    if (!screen || (only && only !== screen)) return;
    this.stopGovernor();
    screen.getTracks().forEach((t) => t.stop());
    this.set({ screen: null, sharing: null, watching: this.snap.watching.filter((id) => id !== this.snap.deviceId) });
    this.send({ type: "state", sharing: null });
    await this.transport?.unpublish(["screen", "screen_audio"]).catch(() => undefined);
  }

  /** Size, frame rate and bitrate of the stream in focus, for the Connection panel. */
  focusStats(): Promise<import("./transport").VideoStats | null> | null {
    const focus = this.snap.watching[0];
    if (!focus || focus === this.snap.deviceId || !this.transport) return null;
    return this.transport.videoStats(`${focus}:screen`);
  }

  /** Your own share as it goes out: size, frame rate, bitrate and what holds it back, for the Connection panel. */
  sendStats(): Promise<import("./transport").VideoStats | null> | null {
    if (!this.snap.sharing || !this.transport) return null;
    return this.transport.sentVideoStats("screen");
  }

  /** Opens a stream: it moves to the front of the stage, with its sound. Every share arrives at full quality. */
  watch(deviceId: string): void {
    this.set({ watching: [deviceId, ...this.snap.watching.filter((id) => id !== deviceId)] });
    this.reconcile();
  }

  unwatch(deviceId?: string): void {
    this.set({ watching: deviceId ? this.snap.watching.filter((id) => id !== deviceId) : [] });
    this.reconcile();
  }

  setFocusCamera(deviceId: string | null): void {
    if (deviceId === this.snap.focusCamera) return;
    this.set({ focusCamera: deviceId });
    this.reconcile();
  }

  /** People muted for me changed in prefs: drop or pull their microphones. */
  refreshPlan(): void {
    this.reconcile();
    this.applyPrefs();
  }

  clearNotice(): void {
    this.set({ notice: null, error: null });
  }

  stats(): Promise<ConnectionStats> | null {
    return this.transport?.stats() ?? null;
  }
}
