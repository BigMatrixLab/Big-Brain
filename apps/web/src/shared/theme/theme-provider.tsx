"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from "react";
import {
  DEFAULT_APPEARANCE,
  applyAppearance,
  readStoredAppearance,
  storeAppearance,
  type Appearance,
  type Mode,
  type Theme,
} from "./appearance";
import type { AccentPrefs } from "@big-brain/types";
import { AccentFavicon } from "./accent-favicon";
// Side effect: show times in this device's time zone.
import "../time/display-zone";

// A tiny external store, so the first client render matches the static HTML
// (server snapshot = defaults) and then picks up the stored choice.
let current: Appearance | null = null;
const listeners = new Set<() => void>();

function getSnapshot(): Appearance {
  if (current === null) current = readStoredAppearance(safeStorage());
  return current;
}

function getServerSnapshot(): Appearance {
  return DEFAULT_APPEARANCE;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function safeStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function update(next: Appearance): void {
  current = next;
  applyAppearance(document, next);
  storeAppearance(safeStorage(), next);
  // TODO(settings): also save to the person's profile once the API exists.
  for (const listener of listeners) listener();
}

interface ThemeContextValue extends Appearance {
  setTheme: (theme: Theme) => void;
  setMode: (mode: Mode) => void;
  /** Sets one theme's accent colour (each theme keeps its own). */
  setAccent: <T extends Theme>(theme: T, accent: AccentPrefs[T]) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const appearance = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const setTheme = useCallback((theme: Theme) => update({ ...getSnapshot(), theme }), []);
  const setMode = useCallback((mode: Mode) => update({ ...getSnapshot(), mode }), []);
  const setAccent = useCallback(<T extends Theme>(theme: T, accent: AccentPrefs[T]) => {
    const now = getSnapshot();
    update({ ...now, accent: { ...now.accent, [theme]: accent } });
  }, []);
  const value = useMemo(() => ({ ...appearance, setTheme, setMode, setAccent }), [appearance, setTheme, setMode, setAccent]);
  return (
    <ThemeContext.Provider value={value}>
      {children}
      <AccentFavicon appearance={appearance} />
    </ThemeContext.Provider>
  );
}

/** The current theme, or null outside a ThemeProvider (tests). For markup that differs by theme, not just styles. */
export function useThemeName(): Theme | null {
  return useContext(ThemeContext)?.theme ?? null;
}

export function useAppearance(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useAppearance must be used inside ThemeProvider");
  return value;
}
