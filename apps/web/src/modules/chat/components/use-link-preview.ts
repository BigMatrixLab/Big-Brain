"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { ChatLinkPreview } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { linksIn } from "../lib/file-links";
import { linkPreviewsOn, subscribeLinkPreviews } from "../lib/link-preview-setting";

/** A preview, or null for "this link has none". Remembered for the session so scrolling never asks twice. */
const known = new Map<string, ChatLinkPreview | null>();
const asking = new Map<string, Promise<ChatLinkPreview | null>>();

function load(url: string): Promise<ChatLinkPreview | null> {
  const pending = asking.get(url);
  if (pending) return pending;
  const request = api.chat
    .linkPreview(url)
    // "No preview" is remembered; a failure (busy, offline) is not, so the next render asks again.
    .then((preview) => {
      known.set(url, preview);
      return preview;
    })
    .catch(() => null)
    .finally(() => asking.delete(url));
  asking.set(url, request);
  return request;
}

function previewable(text: string): string | null {
  const own = typeof window === "undefined" ? "" : window.location.host;
  return linksIn(text).find((u) => u.startsWith("https://") && (!own || new URL(u).host !== own)) ?? null;
}

/** The preview of the first link in the message, or null. Nothing is asked when previews are off. */
export function useLinkPreview(text: string): ChatLinkPreview | null {
  const on = useSyncExternalStore(subscribeLinkPreviews, linkPreviewsOn, () => true);
  const url = on ? previewable(text) : null;
  const [preview, setPreview] = useState<ChatLinkPreview | null>(url ? (known.get(url) ?? null) : null);
  useEffect(() => {
    setPreview(null);
    if (!url) return;
    if (known.has(url)) {
      setPreview(known.get(url) ?? null);
      return;
    }
    let live = true;
    void load(url).then((p) => live && setPreview(p));
    return () => {
      live = false;
    };
  }, [url]);
  return preview;
}
