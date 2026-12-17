"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { VoiceDeviceKind, VoicePerson, VoiceStatusInfo } from "@big-brain/types";
import { mockIncomingCall, mockJoinFromPhone } from "@big-brain/api-client/modules/voice-mock";
import { ApiError } from "@big-brain/api-client";
import { useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useViewer } from "@/shared/session/viewer";
import { deviceId } from "../lib/device";
import { takeResume } from "../lib/resume";
import { isTouchDevice } from "../lib/wake-lock";
import { VoiceEngine, joinErrorMessage, type VoiceSnapshot } from "../lib/engine";
import { otherDevicesOf } from "../lib/plan";
import { playRing } from "../lib/sounds";
import { useVoiceShortcuts } from "./use-voice-shortcuts";

/*
 * Voice for the whole signed-in app: one engine per tab, the person's DM line
 * (incoming calls), the two-device notice, and keyboard shortcuts. Mounted in
 * the app shell, so leaving a page never drops a call.
 */

export interface IncomingCall {
  roomId: string;
  caller: VoicePerson;
  video: boolean;
}

export interface PrejoinNotice {
  roomId: string;
  kind: VoiceDeviceKind;
  camera: boolean;
  /** Join muted whatever the saved preference is. */
  muted?: boolean;
}

interface VoiceContextValue {
  engine: VoiceEngine;
  snap: VoiceSnapshot;
  status: VoiceStatusInfo | null;
  /** True while the "Voice is not set up yet" dialog is open. */
  notSetUp: boolean;
  closeNotSetUp: () => void;
  /** Joins, after the two-device notice when the viewer is in the room elsewhere. */
  /** `muted` joins with the microphone off whatever the saved preference is (a notification link). */
  joinRoom: (roomId: string, options?: { camera?: boolean; muted?: boolean }) => Promise<void>;
  prejoin: PrejoinNotice | null;
  confirmPrejoin: () => void;
  cancelPrejoin: () => void;
  incoming: IncomingCall | null;
  acceptCall: (camera: boolean) => Promise<void>;
  declineCall: () => Promise<void>;
  startCall: (conversationId: string, video: boolean) => Promise<void>;
  setDoNotDisturb: (on: boolean) => Promise<void>;
  /** True on the public guest page: a guest has no account, so no DM line, soundboard or voice settings. */
  guest: boolean;
  /** Share a screen, window or tab: the browser's picker opens straight away. Or stop the share running. */
  toggleShare: () => void;
}

const VoiceContext = createContext<VoiceContextValue | null>(null);

let singleton: VoiceEngine | null = null;
function engineInstance(): VoiceEngine {
  singleton ??= new VoiceEngine();
  return singleton;
}

export function VoiceProvider({ children, guest = false }: { children: ReactNode; guest?: boolean }) {
  const engine = engineInstance();
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
  const { viewer } = useViewer();
  const { toast } = useToast();
  const [status, setStatus] = useState<VoiceStatusInfo | null>(null);
  const [notSetUp, setNotSetUp] = useState(false);
  const [prejoin, setPrejoin] = useState<PrejoinNotice | null>(null);
  const [incoming, setIncoming] = useState<IncomingCall | null>(null);
  const statusRef = useRef<VoiceStatusInfo | null>(null);
  useVoiceShortcuts(engine, snap);

  useEffect(() => {
    // A guest cannot read the voice status; the room's own join says when voice is not set up.
    if (guest) {
      const s: VoiceStatusInfo = { configured: true, setupUrl: null, doNotDisturb: false };
      statusRef.current = s;
      setStatus(s);
      return;
    }
    let live = true;
    api.voice
      .status()
      .then((s) => {
        if (!live) return;
        statusRef.current = s;
        setStatus(s);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [viewer.id, guest]);

  // Closing the tab leaves the room at once (a request that outlives the page), not after the reconnect grace.
  useEffect(() => {
    const onHide = (event: PageTransitionEvent) => {
      if (event.persisted) return;
      // A phone fires this when you switch apps or lock the screen, not only when the tab closes, so it must not end
      // the call there: the call stays up in the background and the server keeps the device. A computer leaves at once.
      if (isTouchDevice()) engine.markAway();
      else engine.leaveOnUnload();
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [engine]);

  // The page reloaded by itself during a call (a new release, a failed chunk): join the same room again.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || guest || !status?.configured) return;
    resumed.current = true;
    const record = takeResume(Date.now());
    if (record) void engine.join(record.roomId, viewer.id, { muted: record.muted });
  }, [engine, guest, status?.configured, viewer.id]);

  // The DM line: incoming calls ring on every device of the person.
  useEffect(() => {
    if (!status?.configured || guest) return;
    return api.voice.connectLine((event) => {
      if (event.type === "ring") setIncoming({ roomId: event.roomId, caller: event.caller, video: event.video });
      else setIncoming((cur) => (cur?.roomId === event.roomId ? null : cur));
    });
  }, [status?.configured, guest]);

  // Ring while a call is waiting, for at most 30 seconds.
  useEffect(() => {
    if (!incoming) return;
    playRing();
    const ring = setInterval(playRing, 2000);
    const stop = setTimeout(() => setIncoming(null), 30_000);
    return () => {
      clearInterval(ring);
      clearTimeout(stop);
    };
  }, [incoming]);

  // Notices from the engine (moderation, dropped calls) as toasts.
  useEffect(() => {
    if (!snap.notice && !snap.error) return;
    toast({ title: snap.error ?? snap.notice, tone: snap.error ? "danger" : "info" });
    engine.clearNotice();
  }, [snap.notice, snap.error, toast, engine]);

  // Development and e2e: drive the mock from the console or a test.
  useEffect(() => {
    if (api.mode !== "mock") return;
    const w = window as unknown as { bbVoiceMock?: unknown };
    w.bbVoiceMock = { joinFromPhone: mockJoinFromPhone, incomingCall: mockIncomingCall };
    return () => {
      delete w.bbVoiceMock;
    };
  }, []);

  const join = useCallback(
    async (roomId: string, camera: boolean, muted?: boolean) => {
      const ok = await engine.join(roomId, viewer.id, { camera, ...(muted === undefined ? {} : { muted }) });
      if (!ok) return;
    },
    [engine, viewer.id],
  );

  const joinRoom = useCallback(
    async (roomId: string, options: { camera?: boolean; muted?: boolean } = {}) => {
      const s = statusRef.current ?? (await api.voice.status().catch(() => null));
      if (!s?.configured) {
        setNotSetUp(true);
        return;
      }
      try {
        const detail = await api.voice.room(roomId);
        if (detail.joinProblem) {
          toast({ title: detail.joinProblem, tone: "danger" });
          return;
        }
        const others = otherDevicesOf(detail.room, viewer.id, deviceId());
        const first = others[0];
        if (first && !others.every((d) => d.soundElsewhere)) {
          setPrejoin({ roomId, kind: first.kind, camera: !!options.camera, muted: options.muted });
          return;
        }
      } catch (e) {
        toast({ title: joinErrorMessage(e), tone: "danger" });
        return;
      }
      await join(roomId, !!options.camera, options.muted);
    },
    [join, toast, viewer.id],
  );

  const value = useMemo<VoiceContextValue>(
    () => ({
      engine,
      snap,
      status,
      notSetUp,
      guest,
      closeNotSetUp: () => setNotSetUp(false),
      joinRoom,
      prejoin,
      confirmPrejoin: () => {
        const p = prejoin;
        setPrejoin(null);
        if (p) void join(p.roomId, p.camera, p.muted);
      },
      cancelPrejoin: () => setPrejoin(null),
      incoming,
      acceptCall: async (camera) => {
        const call = incoming;
        setIncoming(null);
        if (!call) return;
        await api.voice.answer(call.roomId).catch(() => undefined);
        await join(call.roomId, camera);
      },
      declineCall: async () => {
        const call = incoming;
        setIncoming(null);
        if (call) await api.voice.decline(call.roomId).catch(() => undefined);
      },
      startCall: async (conversationId, video) => {
        if (!statusRef.current?.configured) {
          setNotSetUp(true);
          return;
        }
        const ok = await engine.join(conversationId, viewer.id, { camera: video });
        if (!ok) return;
        try {
          const started = await api.voice.call(conversationId, video);
          if (started.doNotDisturb.length > 0 && started.ringing.length === 0) toast({ title: "Do not disturb is on for everyone you called. They will see you in the call when they open the DM.", tone: "info" });
        } catch (e) {
          toast({ title: joinErrorMessage(e), tone: "danger" });
        }
      },
      setDoNotDisturb: async (on) => {
        const next = await api.voice.setDoNotDisturb(on);
        const s = { ...(statusRef.current ?? { configured: false, setupUrl: null }), doNotDisturb: next };
        statusRef.current = s;
        setStatus(s);
      },
      toggleShare: () => {
        if (engine.getSnapshot().screen) {
          void engine.stopLive();
          return;
        }
        engine.goLive().catch((e: unknown) => {
          // Cancelling the browser's picker is not an error worth a toast.
          if (e instanceof DOMException && e.name === "NotAllowedError") return;
          // Say why, so a failure can be told apart (the browser's capture, or the voice service).
          console.error("Screen share failed", e);
          const why = e instanceof ApiError ? e.message : e instanceof Error ? `${e.name}: ${e.message}` : String(e);
          toast({ title: "Could not share your screen. Try again, or pick another window.", description: why, tone: "danger" });
        });
      },
    }),
    [engine, snap, status, notSetUp, guest, joinRoom, prejoin, join, incoming, viewer.id, toast],
  );
  return <VoiceContext.Provider value={value}>{children}</VoiceContext.Provider>;
}

export function useVoice(): VoiceContextValue {
  const value = useContext(VoiceContext);
  if (!value) throw new Error("useVoice must be used inside <VoiceProvider>.");
  return value;
}
