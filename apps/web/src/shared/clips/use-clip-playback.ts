"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ClipPlayback } from "@big-brain/types";
import { ApiError } from "@big-brain/api-client";
import { api } from "@/shared/api/client";

export type ClipPlaybackStatus = "loading" | "ready" | "removed" | "error";

/** Signed links last a few minutes on the server; ask again a little before they would run out. */
export const PLAYBACK_TTL_MS = 4 * 60 * 1000;

interface Entry {
  playback: ClipPlayback;
  at: number;
}

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<ClipPlayback>>();

export function isFresh(entry: { at: number } | undefined, now: number, ttl: number = PLAYBACK_TTL_MS): boolean {
  return !!entry && now - entry.at < ttl;
}

/** One request per clip at a time, cached for a few minutes. `force` asks again (Replay, Retry). */
export function loadClipPlayback(clipId: string, force = false, now: () => number = Date.now): Promise<ClipPlayback> {
  const hit = cache.get(clipId);
  if (!force && hit && isFresh(hit, now())) return Promise.resolve(hit.playback);
  const pending = inflight.get(clipId);
  if (pending && !force) return pending;
  const request = api.clips
    .play(clipId)
    .then((playback) => {
      cache.set(clipId, { playback, at: now() });
      return playback;
    })
    .catch((error: unknown) => {
      cache.delete(clipId);
      throw error;
    })
    .finally(() => {
      if (inflight.get(clipId) === request) inflight.delete(clipId);
    });
  inflight.set(clipId, request);
  return request;
}

/** A cached playback that is still fresh, or null. Lets a card paint its poster without a flash. */
export function peekClipPlayback(clipId: string, now: number = Date.now()): ClipPlayback | null {
  const hit = cache.get(clipId);
  return hit && isFresh(hit, now) ? hit.playback : null;
}

export function forgetClipPlayback(clipId?: string): void {
  if (clipId) cache.delete(clipId);
  else cache.clear();
}

/**
 * The signed addresses for a clip. Pass null to wait (the player is not needed yet): the hook then stays "loading"
 * and asks nothing. `retry` asks again after an error; `refresh` asks again after the links may have expired.
 */
export function useClipPlayback(clipId: string | null): {
  status: ClipPlaybackStatus;
  playback: ClipPlayback | null;
  retry(): void;
  refresh(): void;
} {
  const [state, setState] = useState<{ id: string | null; status: ClipPlaybackStatus; playback: ClipPlayback | null }>({
    id: null,
    status: "loading",
    playback: null,
  });
  const [attempt, setAttempt] = useState(0);
  const force = useRef(false);

  useEffect(() => {
    if (!clipId) return;
    let cancelled = false;
    const forced = force.current;
    force.current = false;
    const cached = forced ? null : peekClipPlayback(clipId);
    if (cached) {
      setState({ id: clipId, status: "ready", playback: cached });
      return;
    }
    setState((s) => (s.id === clipId && s.playback ? s : { id: clipId, status: "loading", playback: null }));
    loadClipPlayback(clipId, forced)
      .then((playback) => !cancelled && setState({ id: clipId, status: "ready", playback }))
      .catch((error: unknown) => {
        if (cancelled) return;
        const removed = error instanceof ApiError && error.code === "not_found";
        setState({ id: clipId, status: removed ? "removed" : "error", playback: null });
      });
    return () => {
      cancelled = true;
    };
  }, [clipId, attempt]);

  const reload = useCallback(() => {
    force.current = true;
    setAttempt((n) => n + 1);
  }, []);

  if (!clipId || state.id !== clipId) return { status: "loading", playback: null, retry: reload, refresh: reload };
  return { status: state.status, playback: state.playback, retry: reload, refresh: reload };
}
