"use client";

import { useEffect } from "react";
import { captureInstallPrompt } from "./install-prompt";

/** Registers /sw.js (offline page and Web Push) in production builds, and keeps the install prompt. */
export function ServiceWorker() {
  // Keep the browser's install prompt for the install reminder, which may open later.
  useEffect(() => captureInstallPrompt(), []);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Not fatal: the app works without it, only offline and push are lost.
    });
  }, []);
  return null;
}
