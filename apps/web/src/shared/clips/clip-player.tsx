"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, Play, RotateCcw, Video, Volume2, VolumeX } from "lucide-react";
import type { ClipPlayback } from "@big-brain/types";
import { Button, IconButton, Skeleton, cx } from "@big-brain/ui";
import { useClipPlayback } from "./use-clip-playback";
import { useReducedMotion } from "./use-reduced-motion";

export interface ClipPlayerProps {
  clipId: string;
  title: string;
  durationMs: number;
  /** Start once, with sound, as soon as the clip is ready. Never loops. */
  autoPlay: boolean;
  className?: string;
  /** Called when the clip reaches its end. */
  onEnded?: () => void;
  /** The smaller player for meetings and dense lists. */
  compact?: boolean;
  /** The clip's shape, when known, so the log does not jump. Default 16:9. */
  width?: number | null;
  height?: number | null;
}

type Mode = "idle" | "playing" | "ended";

function aspectOf(width?: number | null, height?: number | null): string {
  return width && height ? `${width} / ${height}` : "16 / 9";
}

/**
 * A clip in the chat log: its poster with a Play button. It asks for its signed link when it scrolls into view, plays
 * once (with sound) when `autoPlay` is on, then rests on the poster with Replay. Controls: play or replay, and mute.
 */
export function ClipPlayer({ clipId, title, durationMs, autoPlay, className, onEnded, compact, width, height }: ClipPlayerProps) {
  const reduced = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [wanted, setWanted] = useState(false);
  const { status, playback, retry, refresh } = useClipPlayback(near || wanted || autoPlay ? clipId : null);
  const [mode, setMode] = useState<Mode>("idle");
  const [muted, setMuted] = useState(false);
  const [blocked, setBlocked] = useState(false);
  // A start that is waiting for the (fresh) signed link. `stale` is the answer we must not use any more.
  const pending = useRef<{ stale: ClipPlayback | null } | null>(null);
  const autoStarted = useRef(false);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;

  // Ask for the link when the clip comes into view (and only then), so a long log is not a burst of requests.
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "120px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const begin = useCallback(async () => {
    const v = video.current;
    if (!v) return;
    pending.current = null;
    setBlocked(false);
    v.currentTime = 0;
    v.muted = false;
    setMuted(false);
    try {
      await v.play();
    } catch {
      // The browser refused sound: play muted and offer "Tap to hear".
      v.muted = true;
      setMuted(true);
      setBlocked(true);
      try {
        await v.play();
      } catch {
        setMode("idle");
        setBlocked(false);
      }
    }
  }, []);

  // Start once the link (fresh, when asked) is in and the video element has it.
  const src = playback?.videoUrl ?? null;
  useEffect(() => {
    const wait = pending.current;
    if (!wait || status !== "ready" || !playback || playback === wait.stale) return;
    void begin();
  }, [status, playback, begin]);

  // Autoplay: only once, and never for people who asked for less motion.
  useEffect(() => {
    if (!autoPlay || reduced || autoStarted.current || status !== "ready") return;
    autoStarted.current = true;
    pending.current = { stale: null };
    void begin();
  }, [autoPlay, reduced, status, begin]);

  const play = () => {
    setWanted(true);
    if (mode === "ended" || !src) {
      // Replay (or a first press before the link is in): get a fresh link, then start.
      pending.current = { stale: mode === "ended" ? playback : null };
      if (mode === "ended") refresh();
      else if (status === "error") retry();
      return;
    }
    void begin();
  };

  const toggleMute = () => {
    const v = video.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    if (!v.muted) setBlocked(false);
  };

  const tapToHear = () => {
    const v = video.current;
    if (!v) return;
    v.muted = false;
    setMuted(false);
    setBlocked(false);
  };

  const shell = cx("relative w-full overflow-hidden rounded-card border border-separator bg-surface-raised", compact ? "max-w-[240px]" : "max-w-[360px]", className);
  const frame = { aspectRatio: aspectOf(width, height) } as const;

  if (status === "removed") {
    return (
      <div ref={box} className={cx(shell, "flex items-center justify-center gap-2 px-3 py-4 text-text-muted")} style={frame} role="status">
        <Video className="bb-ico" aria-hidden />
        <span className="type-ui">This clip was removed.</span>
      </div>
    );
  }
  if (status === "error") {
    return (
      <div ref={box} className={cx(shell, "flex flex-col items-center justify-center gap-2 px-3 py-4 text-center")} style={frame} role="alert">
        <span className="inline-flex items-center gap-2 text-danger">
          <CircleAlert className="bb-ico" aria-hidden />
          <span className="type-ui">Could not load this clip</span>
        </span>
        <Button size="sm" variant="secondary" icon={RotateCcw} onClick={retry}>
          Retry
        </Button>
      </div>
    );
  }

  const ready = status === "ready" && !!playback;
  const label = `${title}, ${Math.max(1, Math.round(durationMs / 1000))} seconds`;

  return (
    <div ref={box} className={shell} style={frame} role="group" aria-label={label}>
      {ready ? (
        <video
          ref={video}
          key={src}
          src={playback.videoUrl}
          poster={playback.posterUrl ?? undefined}
          preload="none"
          playsInline
          loop={false}
          controls={false}
          disablePictureInPicture
          aria-label={title}
          className="absolute inset-0 h-full w-full object-contain"
          onPlaying={() => setMode("playing")}
          onPause={() => {
            const v = video.current;
            if (v && !v.ended) setMode("idle");
          }}
          onEnded={() => {
            setMode("ended");
            setBlocked(false);
            onEndedRef.current?.();
            video.current?.load(); // back to the poster
          }}
          onError={() => setMode("idle")}
        />
      ) : (
        <div className="absolute inset-0 flex items-center justify-center" aria-hidden={status === "loading"}>
          <Skeleton shape="block" width="100%" height="100%" />
        </div>
      )}

      {mode !== "playing" ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <Button variant="secondary" icon={mode === "ended" ? RotateCcw : Play} onClick={play} aria-label={mode === "ended" ? `Replay ${title}` : `Play ${title}`}>
            {mode === "ended" ? "Replay" : "Play"}
          </Button>
        </div>
      ) : (
        <>
          {blocked ? (
            <div className="absolute left-2 top-2">
              <Button size="sm" variant="secondary" icon={Volume2} onClick={tapToHear}>
                Tap to hear
              </Button>
            </div>
          ) : null}
          <div className="absolute bottom-2 right-2">
            <IconButton variant="secondary" size="sm" icon={muted ? VolumeX : Volume2} label={muted ? "Unmute clip" : "Mute clip"} pressed={muted} onClick={toggleMute} />
          </div>
        </>
      )}
    </div>
  );
}
