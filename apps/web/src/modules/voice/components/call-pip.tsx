"use client";

import { useEffect, useRef } from "react";
import VoiceOrb, { type VoiceOrbHandle } from "@/components/ui/voice-orb";
import { closeOrbPip, setOrbPipVideo } from "../lib/pip";
import { levelStrength } from "../lib/wave";
import { isTouchDevice } from "../lib/wake-lock";
import { useVoice } from "./voice-provider";

/*
 * The call as a floating orb on a phone, for when you leave the app: a hidden orb is drawn on a timer into a canvas,
 * and a hidden <video> plays that canvas so the browser can float it (picture in picture). Opening it is pip.ts's
 * job: on its own when the browser allows it on leaving the page, or from "Float the call" in the meeting's More menu.
 *
 * Why it matters beyond the picture: Chrome on Android keeps a background page's microphone sending only while that
 * page has a picture in picture window. Without one, the microphone light stays on and everyone hears silence.
 */

const SIZE = 320;
// The orb draws at up to 4x its size; a smaller one keeps that canvas light on a phone.
const ORB_SIZE = 160;
const FPS = 15;
// Speaking, as renderAt expects the four state weights (idle, listening, thinking, speaking).
const SPEAKING = [0, 0, 0, 1];
const IDLE = [1, 0, 0, 0];

export function CallPip() {
  const { engine, snap } = useVoice();
  const inCall = snap.phase !== "idle" && !!snap.roomId;
  if (!inCall || !isTouchDevice()) return null;
  return <OrbFeed engine={engine} muted={snap.muted} hearing={!!snap.room?.devices.some((d) => d.speaking && d.deviceId !== snap.deviceId)} />;
}

function OrbFeed({ engine, muted, hearing }: { engine: ReturnType<typeof useVoice>["engine"]; muted: boolean; hearing: boolean }) {
  const orb = useRef<VoiceOrbHandle>(null);
  const host = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const state = useRef({ muted, hearing });
  state.current = { muted, hearing };

  useEffect(() => {
    const el = video.current;
    const box = host.current;
    if (!el || !box) return;
    const out = document.createElement("canvas");
    out.width = out.height = SIZE;
    const ctx = out.getContext("2d");
    if (!ctx || typeof out.captureStream !== "function") return;
    el.srcObject = out.captureStream(FPS);
    void el.play().catch(() => undefined);
    setOrbPipVideo(el);
    const background = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#0b0f0e";
    const started = performance.now();
    let smooth = 0;

    const frame = () => {
      const { muted: off, hearing: others } = state.current;
      const mine = off ? 0 : levelStrength(engine.micLevel());
      // Someone else talking: a gentle speech-like swell, as the bubble does (their level is not measured here).
      const t = (performance.now() - started) / 1000;
      const theirs = others ? Math.max(0, 0.45 + Math.sin(t * 7.3) * 0.35 + Math.sin(t * 3.1 + 1) * 0.25) : 0;
      smooth += (Math.max(mine, theirs) - smooth) * 0.35;
      const active = smooth > 0.04;
      orb.current?.renderAt(t, { weights: active ? SPEAKING : IDLE, bands: [smooth, smooth * 0.85, smooth * 0.6] });
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, SIZE, SIZE);
      ctx.globalAlpha = off ? 0.5 : 1;
      for (const layer of box.querySelectorAll("canvas")) ctx.drawImage(layer, 0, 0, SIZE, SIZE);
      ctx.globalAlpha = 1;
    };
    frame();
    // A timer, not animation frames: those stop the moment the page is hidden, which is exactly when this is seen.
    const timer = window.setInterval(frame, 1000 / FPS);
    return () => {
      window.clearInterval(timer);
      void closeOrbPip();
      setOrbPipVideo(null);
      el.srcObject = null;
    };
  }, [engine]);

  // Mute and hang up in the floating window (Chrome shows the microphone state from this).
  useEffect(() => {
    const session = (navigator as Navigator & { mediaSession?: MediaSession & { setMicrophoneActive?: (on: boolean) => void } }).mediaSession;
    try {
      session?.setMicrophoneActive?.(!muted);
    } catch {
      // Not in this browser.
    }
  }, [muted]);

  return (
    <div aria-hidden style={{ position: "fixed", left: -10000, top: 0, width: ORB_SIZE, height: ORB_SIZE, pointerEvents: "none" }}>
      <div ref={host} style={{ width: ORB_SIZE, height: ORB_SIZE }}>
        <VoiceOrb ref={orb} recording solid particles={6000} />
      </div>
      {/* Safari floats a playing video with this attribute on its own when the app goes to the background. */}
      <video ref={video} muted playsInline autoPlay {...{ autopictureinpicture: "" }} style={{ position: "fixed", left: 0, top: 0, width: 2, height: 2, opacity: 0.01 }} />
    </div>
  );
}
