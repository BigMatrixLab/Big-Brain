"use client";

import { useEffect, useRef, useState } from "react";
import { Headphones, Video, VideoOff } from "lucide-react";
import { Button } from "@big-brain/ui";
import { LevelMeter } from "../lib/media";

/** Why a device check could not start, in words a guest can act on. */
export function deviceCheckMessage(e: unknown): string {
  if (e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError")) return "Allow the microphone and camera for this page in your browser, then check again.";
  if (e instanceof DOMException && e.name === "NotFoundError") return "No microphone or camera was found. Plug one in, then check again.";
  return "Could not check your devices.";
}

/**
 * An optional look at the camera and a live microphone meter before joining. Everything stays on this device;
 * both tracks stop as soon as the check is closed or the page leaves.
 */
export function GuestDeviceCheck() {
  const [on, setOn] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [hasVideo, setHasVideo] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null;
    let ctx: AudioContext | null = null;
    let meter: LevelMeter | null = null;
    let timer = 0;
    let live = true;
    const start = async () => {
      try {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
        } catch (e) {
          // No camera is fine: check the microphone alone.
          if (e instanceof DOMException && e.name === "NotFoundError") stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          else throw e;
        }
        if (!live) return stream.getTracks().forEach((t) => t.stop());
        setHasVideo(stream.getVideoTracks().length > 0);
        if (video.current) video.current.srcObject = stream;
        const audio = stream.getAudioTracks()[0];
        if (audio) {
          ctx = new AudioContext();
          meter = new LevelMeter(audio, ctx);
          timer = window.setInterval(() => setLevel(meter?.level() ?? 0), 100);
        }
      } catch (e) {
        setProblem(deviceCheckMessage(e));
        setOn(false);
      }
    };
    void start();
    return () => {
      live = false;
      window.clearInterval(timer);
      meter?.close();
      void ctx?.close();
      stream?.getTracks().forEach((t) => t.stop());
      setLevel(0);
      setHasVideo(false);
    };
  }, [on]);

  return (
    <div className="flex flex-col gap-3">
      {on ? (
        <div className="flex flex-col gap-3 rounded-card border border-separator p-3">
          <div className="flex aspect-video items-center justify-center overflow-hidden rounded-card bg-surface-sunken">
            <video ref={video} autoPlay playsInline muted className={hasVideo ? "h-full w-full -scale-x-100 object-cover" : "hidden"} />
            {hasVideo ? null : (
              <span className="bb-muted inline-flex items-center gap-2 type-meta">
                <VideoOff className="bb-ico" aria-hidden />
                No camera found
              </span>
            )}
          </div>
          <div className="flex items-center gap-3">
            <Headphones className="bb-ico shrink-0" aria-hidden />
            <div role="meter" aria-label="Microphone level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level)} className="h-2 flex-1 overflow-hidden rounded-full border border-separator bg-surface-sunken">
              <div className="h-full bg-accent transition-[width] duration-100" style={{ width: `${level}%` }} />
            </div>
          </div>
          <p className="bb-muted m-0 type-meta">Say something. The bar moves when your microphone hears you. Nothing is recorded or sent.</p>
          <Button size="sm" onClick={() => setOn(false)}>
            Stop the check
          </Button>
        </div>
      ) : (
        <Button icon={Video} onClick={() => { setProblem(null); setOn(true); }}>
          Check my camera and microphone
        </Button>
      )}
      {problem ? (
        <p role="alert" className="m-0 type-ui text-danger">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
