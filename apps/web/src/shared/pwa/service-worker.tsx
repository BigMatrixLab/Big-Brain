"use client";

import { useEffect } from "react";

/** Registers /sw.js (offline page and Web Push) in production builds. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Not fatal: the app works without it, only offline and push are lost.
    });
  }, []);
  return null;
}
