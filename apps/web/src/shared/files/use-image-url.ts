"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { api } from "@/shared/api/client";

/** Signed links live 5 minutes on the server; reuse one for 4 so it never expires under an <img>. */
export const IMAGE_URL_TTL_MS = 4 * 60 * 1000;

export type ImageUrlStatus = "idle" | "loading" | "ready" | "error";

interface Entry {
  url: string;
  fetchedAt: number;
}

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<string>>();

function fresh(entry: Entry | undefined, now: number): entry is Entry {
  return !!entry && now - entry.fetchedAt < IMAGE_URL_TTL_MS;
}

/** One signed link per file at a time: cached for the session, de-duplicated while in flight. */
export function loadImageUrl(fileId: string, force = false, now: () => number = Date.now): Promise<string> {
  const hit = cache.get(fileId);
  if (!force && fresh(hit, now())) return Promise.resolve(hit.url);
  const pending = inflight.get(fileId);
  if (pending) return pending;
  const request = api.files
    .url(fileId)
    .then((url) => {
      cache.set(fileId, { url, fetchedAt: now() });
      return url;
    })
    .finally(() => inflight.delete(fileId));
  inflight.set(fileId, request);
  return request;
}

/** Test hook: forget every cached link. */
export function clearImageUrlCache(): void {
  cache.clear();
  inflight.clear();
}

/** The signed link for an image file. Fetches only when `enabled` (for example once it scrolls into view). */
export function useImageUrl(fileId: string | null, options: { enabled?: boolean } = {}): { url: string | null; status: ImageUrlStatus; retry: () => void } {
  const enabled = options.enabled ?? true;
  const [state, setState] = useState<{ url: string | null; status: ImageUrlStatus }>(() => {
    const hit = fileId ? cache.get(fileId) : undefined;
    return fresh(hit, Date.now()) ? { url: hit.url, status: "ready" } : { url: null, status: "idle" };
  });
  const [attempt, setAttempt] = useState(0);
  const forceNext = useRef(false);

  useEffect(() => {
    if (!fileId || !enabled) return;
    let cancelled = false;
    const force = forceNext.current;
    forceNext.current = false;
    const hit = cache.get(fileId);
    if (!force && fresh(hit, Date.now())) {
      setState({ url: hit.url, status: "ready" });
    } else {
      setState((s) => ({ url: s.url, status: "loading" }));
      loadImageUrl(fileId, force).then(
        (url) => !cancelled && setState({ url, status: "ready" }),
        () => !cancelled && setState({ url: null, status: "error" }),
      );
    }
    // Refetch just before the cached link goes stale, so a long-open chat keeps working.
    const age = hit ? Date.now() - hit.fetchedAt : 0;
    const timer = window.setTimeout(() => !cancelled && setAttempt((n) => n + 1), Math.max(1000, IMAGE_URL_TTL_MS - age));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [fileId, enabled, attempt]);

  const retry = useCallback(() => {
    forceNext.current = true;
    setAttempt((n) => n + 1);
  }, []);

  return { url: fileId ? state.url : null, status: fileId ? state.status : "idle", retry };
}

/** True once the element has been near the viewport (200px margin). Fires once, then stops observing. */
export function useInView(ref: RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (seen || !el) return;
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref, seen]);
  return seen;
}
