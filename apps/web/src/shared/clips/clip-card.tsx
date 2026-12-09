"use client";

import { useEffect, useRef, useState } from "react";
import { CircleAlert, Lock, Video } from "lucide-react";
import type { Clip } from "@big-brain/types";
import { Skeleton, Spinner, cx } from "@big-brain/ui";
import { formatClipDuration } from "./clip-format";
import { useClipPlayback } from "./use-clip-playback";

const LONG_PRESS_MS = 450;

export interface ClipCardProps {
  clip: Clip;
  busy: boolean;
  /** Why the last pick failed, shown on the card. */
  error?: string;
  disabled?: boolean;
  onPick: (clip: Clip) => void;
}

/**
 * One clip in the grid: poster, title, length and a Private or System tag. The poster is asked for only when the card
 * is near the screen. Hover (mouse) or a long press (touch) previews the clip muted; click or Enter picks it.
 */
export function ClipCard({ clip, busy, error, disabled, onPick }: ClipCardProps) {
  const box = useRef<HTMLButtonElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [near, setNear] = useState(false);
  const [preview, setPreview] = useState(false);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const { status, playback } = useClipPlayback(near ? clip.id : null);

  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { rootMargin: "160px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // A preview plays muted and stops by itself at the end.
  useEffect(() => {
    const v = video.current;
    if (!preview || !v) return;
    v.muted = true;
    v.currentTime = 0;
    v.play().catch(() => setPreview(false));
  }, [preview, playback]);

  useEffect(() => () => void (pressTimer.current && clearTimeout(pressTimer.current)), []);

  const stopPreview = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
    setPreview(false);
  };

  const showPreview = () => {
    if (status === "ready") setPreview(true);
  };

  const ratio = clip.width && clip.height ? `${clip.width} / ${clip.height}` : "16 / 9";
  const description = [clip.title, formatClipDuration(clip.durationMs), clip.visibility === "private" ? "Private" : null, clip.system ? "System clip" : null].filter(Boolean).join(", ");

  return (
    <li className="m-0 min-w-0 list-none">
      <button
        ref={box}
        type="button"
        disabled={disabled || busy}
        aria-label={`Send ${description}`}
        aria-busy={busy || undefined}
        onClick={() => {
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          stopPreview();
          onPick(clip);
        }}
        onPointerEnter={(e) => e.pointerType === "mouse" && showPreview()}
        onPointerLeave={stopPreview}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse") return;
          longPressed.current = false;
          pressTimer.current = setTimeout(() => {
            longPressed.current = true;
            showPreview();
          }, LONG_PRESS_MS);
        }}
        onPointerUp={() => {
          if (pressTimer.current) clearTimeout(pressTimer.current);
          if (longPressed.current) setTimeout(() => setPreview(false), 0);
        }}
        onPointerCancel={stopPreview}
        onContextMenu={(e) => longPressed.current && e.preventDefault()}
        className={cx(
          "group flex w-full flex-col gap-1.5 rounded-card border border-separator bg-surface p-1.5 text-left transition-colors",
          "hover:border-accent-text focus-visible:shadow-focus focus-visible:outline-none enabled:cursor-pointer disabled:cursor-not-allowed disabled:opacity-70",
        )}
      >
        <span className="relative block w-full overflow-hidden rounded-md bg-bg" style={{ aspectRatio: ratio }}>
          {status === "ready" && playback ? (
            <video
              ref={video}
              src={preview ? playback.videoUrl : undefined}
              poster={playback.posterUrl ?? undefined}
              preload="none"
              muted
              playsInline
              loop={false}
              aria-hidden
              tabIndex={-1}
              className="absolute inset-0 h-full w-full object-cover"
              onEnded={() => setPreview(false)}
            />
          ) : (
            <span className="absolute inset-0 flex items-center justify-center text-text-muted" aria-hidden>
              {status === "error" ? <CircleAlert className="bb-ico" /> : status === "removed" ? <Video className="bb-ico" /> : <Skeleton shape="block" width="100%" height="100%" />}
            </span>
          )}
          <span className="type-meta absolute bottom-1 right-1 rounded-sm bg-surface-raised px-1.5 tabular-nums text-text">{formatClipDuration(clip.durationMs)}</span>
          {busy ? (
            <span className="absolute inset-0 flex items-center justify-center bg-surface-raised/85">
              <Spinner srLabel="Sending clip" />
            </span>
          ) : null}
        </span>
        <span className="type-ui min-w-0 truncate px-0.5 font-medium text-text">{clip.title}</span>
        <span className="type-meta flex min-w-0 items-center gap-2 px-0.5 text-text-muted">
          {clip.visibility === "private" ? (
            <span className="inline-flex items-center gap-1">
              <Lock className="bb-ico" aria-hidden />
              Private
            </span>
          ) : null}
          {clip.system ? <span className="rounded-chip bg-accent-soft px-1.5 text-accent-text">System</span> : null}
        </span>
      </button>
      {error ? (
        <p role="alert" className="type-meta m-0 mt-1 flex items-start gap-1 text-danger">
          <CircleAlert className="bb-ico mt-0.5 shrink-0" aria-hidden />
          {error}
        </p>
      ) : null}
    </li>
  );
}
