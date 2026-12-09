"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Volume2, X } from "lucide-react";
import { cx, useToast } from "@big-brain/ui";
import { useClipPlayback } from "@/shared/clips/use-clip-playback";
import { useClipPrefs } from "@/shared/clips/prefs";
import { CLIP_GRACE_MS, CLIP_LINGER_MS, clipCaption, clipView } from "../lib/clip-sound";
import { clipTitle } from "../lib/clip-titles";
import type { ClipPlay } from "../lib/engine";
import { getPrefs } from "../lib/prefs";
import { forgetClip } from "../lib/recent-clips";
import { useVoice } from "./voice-provider";

interface Running extends ClipPlay {
  seq: number;
  /** Decided when the clip arrived: the floating video shows, or only the sound plays. */
  visible: boolean;
}

/**
 * Plays the clips other people (and you) press in a meeting. One at a time: a new clip replaces the one playing.
 * Always mounted with the voice overlays, so the sound also plays while another page is open. The small video sits in
 * the bottom right corner of the meeting window when it is open, else of the screen.
 */
export function ClipPlayer() {
  const { engine } = useVoice();
  const { meetingVideo } = useClipPrefs();
  const videoPref = useRef(meetingVideo);
  videoPref.current = meetingVideo;
  const [run, setRun] = useState<Running | null>(null);
  const seq = useRef(0);

  useEffect(
    () =>
      engine.onClip((play) => {
        const view = clipView({
          soundboardOff: getPrefs().soundboardOff,
          soundOff: false,
          meetingVideo: videoPref.current,
          tabVisible: typeof document === "undefined" || document.visibilityState === "visible",
        });
        if (view.skip) return;
        seq.current += 1;
        setRun({ ...play, seq: seq.current, visible: view.visible });
      }),
    [engine],
  );

  // Leaving the call ends whatever is playing.
  const idle = useVoice().snap.phase === "idle";
  useEffect(() => {
    if (idle) setRun(null);
  }, [idle]);

  const done = useCallback((s: number) => setRun((r) => (r && r.seq === s ? null : r)), []);
  if (!run) return null;
  return <ClipRun key={run.seq} run={run} onDone={() => done(run.seq)} />;
}

function ClipRun({ run, onDone: finish }: { run: Running; onDone: () => void }) {
  const finishRef = useRef(finish);
  finishRef.current = finish;
  const onDone = useCallback(() => finishRef.current(), []);
  const { toast } = useToast();
  const { status, playback, refresh } = useClipPlayback(run.clipId);
  const { snap } = useVoice();
  const video = useRef<HTMLVideoElement>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [needsTap, setNeedsTap] = useState(false);
  const refreshed = useRef(false);
  const endTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let live = true;
    void clipTitle(run.clipId).then((t) => live && setTitle(t));
    return () => {
      live = false;
    };
  }, [run.clipId]);

  // Removed or unloadable: skipped silently, except the sender hears about it.
  useEffect(() => {
    if (status !== "removed" && status !== "error") return;
    if (status === "removed") forgetClip(run.clipId);
    if (run.mine) toast({ title: "That clip was removed.", tone: "danger" });
    onDone();
  }, [status, run.clipId, run.mine, toast, onDone]);

  // Safety net, and cleanup of the pending close.
  useEffect(() => {
    if (!playback) return;
    const t = setTimeout(onDone, playback.durationMs + CLIP_GRACE_MS);
    return () => clearTimeout(t);
  }, [playback, onDone]);
  useEffect(() => () => clearTimeout(endTimer.current), []);

  // Play once, with sound; if the browser refuses sound, play muted and offer "Tap to hear".
  useEffect(() => {
    const el = video.current;
    if (!el || !playback) return;
    el.volume = Math.min(1, Math.max(0, getPrefs().callVolume / 100));
    el.muted = false;
    el.play().catch(() => {
      el.muted = true;
      setNeedsTap(true);
      el.play().catch(onDone);
    });
  }, [playback, onDone]);

  // Deafening in the middle of a clip silences it.
  useEffect(() => {
    if (video.current && snap.deafened) video.current.muted = true;
  }, [snap.deafened]);

  if (!playback) return null;
  const caption = clipCaption(run.byName, title);
  const element = (
    <video
      ref={video}
      src={playback.videoUrl}
      poster={playback.posterUrl ?? undefined}
      playsInline
      preload="auto"
      aria-label={caption}
      className={run.visible ? "block aspect-video w-full bg-surface-raised object-cover" : "pointer-events-none fixed left-0 top-0 h-px w-px opacity-0"}
      onEnded={() => {
        endTimer.current = setTimeout(onDone, CLIP_LINGER_MS);
      }}
      onError={() => {
        // The signed address may have expired: ask once more, then give up quietly.
        if (refreshed.current) return onDone();
        refreshed.current = true;
        refresh();
      }}
    />
  );
  if (!run.visible) return element;

  const host = typeof document === "undefined" ? null : document.querySelector(".bb-vc-room.is-joined");
  const card = (
    <figure
      role="group"
      aria-label={caption}
      className={cx(
        "z-[80] m-0 w-[280px] max-w-[calc(100%-24px)] overflow-hidden rounded-card bg-surface text-text shadow-menu",
        host ? "absolute bottom-24 right-3" : "fixed bottom-24 right-3",
      )}
    >
      {element}
      <figcaption className="type-meta flex items-center gap-2 px-3 py-2">
        <span className="min-w-0 flex-1 truncate">{caption}</span>
        {needsTap ? (
          <button
            type="button"
            className="type-meta inline-flex min-h-[24px] shrink-0 items-center gap-1 rounded-control bg-accent px-2 text-on-accent focus-visible:outline-none focus-visible:shadow-focus"
            onClick={() => {
              if (video.current) video.current.muted = false;
              setNeedsTap(false);
            }}
          >
            <Volume2 className="h-3.5 w-3.5" aria-hidden />
            Tap to hear
          </button>
        ) : null}
        <button
          type="button"
          aria-label="Close clip"
          title="Close clip"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-control text-text-muted hover:text-text focus-visible:outline-none focus-visible:shadow-focus pointer-coarse:h-11 pointer-coarse:w-11"
          onClick={onDone}
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </figcaption>
    </figure>
  );
  return host ? createPortal(card, host) : card;
}
