"use client";

import { useCallback, useSyncExternalStore } from "react";
import { clearInstallPrompt, getInstallPrompt, subscribeInstallPrompt } from "./install-prompt";

/**
 * "Install app" for any phone or computer. Where the browser offers its own install prompt (Android, Chrome, Edge)
 * `install()` opens it at once and returns true. Elsewhere (iPhone Safari) it returns false and the caller opens the
 * step by step guide. `installed` is true when the app already runs in its own window.
 */
export function useInstallApp(): { installed: boolean; install: () => Promise<boolean> } {
  // Subscribed so a menu re-renders when the browser offers the prompt; install() reads the live value.
  useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt, () => null);
  const installed = useSyncExternalStore(
    () => () => undefined,
    () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true,
    () => false,
  );
  const install = useCallback(async () => {
    const event = getInstallPrompt();
    if (!event) return false;
    await event.prompt();
    await event.userChoice.catch(() => undefined);
    clearInstallPrompt();
    return true;
  }, []);
  return { installed, install };
}
