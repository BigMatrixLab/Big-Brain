"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { subscribeMockSettings } from "@big-brain/api-client";
import { api } from "@/shared/api/client";

/** Overlays the shell owns ("panel" is Standard's context panel below 1024px). Toolbar buttons, menus and shortcuts open them through this. */
export type ShellOverlay = "command" | "notifications" | "shortcuts" | "more" | "panel" | null;

interface ShellContextValue {
  overlay: ShellOverlay;
  open: (overlay: Exclude<ShellOverlay, null>) => void;
  close: () => void;
  /** Unread counts for the nav badges. Null until the first load, or when it failed. */
  unread: { notifications: number | null; chat: number | null };
  /** Loads the counts again (after marking notifications read, for example). */
  refreshUnread: () => void;
  /** Sets the notification count at once, before the server confirms. */
  setUnreadNotifications: (count: number) => void;
}

const ShellContext = createContext<ShellContextValue | null>(null);

const REFRESH_MS = 60_000;

/** Unread counts, reloaded every minute, when the tab comes back, and when the mock viewer changes. */
function useUnreadCounts() {
  const [notifications, setNotifications] = useState<number | null>(null);
  const [chat, setChat] = useState<number | null>(null);
  const request = useRef(0);

  const refresh = useCallback(() => {
    const id = ++request.current;
    // Keep the last numbers on failure, so badges do not flicker away.
    api.notifications
      .unreadCount()
      .then((n) => id === request.current && setNotifications(n))
      .catch(() => undefined);
    api.chat
      .unreadCount()
      .then((n) => id === request.current && setChat(n))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    const unsubscribe = api.mode === "mock" ? subscribeMockSettings(() => refresh()) : () => undefined;
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      unsubscribe();
    };
  }, [refresh]);

  return { notifications, chat, refresh, setNotifications };
}

export function ShellProvider({ children }: { children: ReactNode }) {
  const [overlay, setOverlay] = useState<ShellOverlay>(null);
  const counts = useUnreadCounts();
  const open = useCallback((next: Exclude<ShellOverlay, null>) => setOverlay(next), []);
  const close = useCallback(() => setOverlay(null), []);
  const value = useMemo<ShellContextValue>(
    () => ({
      overlay,
      open,
      close,
      unread: { notifications: counts.notifications, chat: counts.chat },
      refreshUnread: counts.refresh,
      setUnreadNotifications: counts.setNotifications,
    }),
    [overlay, open, close, counts.notifications, counts.chat, counts.refresh, counts.setNotifications],
  );
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellContextValue {
  const value = useContext(ShellContext);
  if (!value) throw new Error("useShell must be used inside the app shell");
  return value;
}
