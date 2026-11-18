"use client";

import { useCallback, useSyncExternalStore } from "react";

/**
 * Per-browser preferences for the shell (sidebar rail, entity filter, recent
 * commands). Storage can be blocked (private windows), so every access is
 * guarded and the app works without it.
 */
export const SHELL_KEYS = {
  sidebar: "bb.sidebar",
  entity: "bb.entity",
  recentCommands: "bb.cmd.recent",
  freshSignIn: "bb.freshSignIn",
} as const;

export function readLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocal(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Blocked storage: the choice still applies until the tab closes.
  }
}

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
const memory = new Map<string, string | null>();

function subscribeKey(key: string, listener: Listener): () => void {
  let set = listeners.get(key);
  if (!set) {
    set = new Set();
    listeners.set(key, set);
  }
  set.add(listener);
  return () => set.delete(listener);
}

function current(key: string): string | null {
  if (!memory.has(key)) memory.set(key, readLocal(key));
  return memory.get(key) ?? null;
}

/**
 * A string preference kept in localStorage and shared by every component that
 * reads the same key. The static render and first hydration use `fallback`.
 */
export function useStoredValue<T extends string>(
  key: string,
  parse: (raw: string | null) => T,
  fallback: T,
): [T, (next: T) => void] {
  const raw = useSyncExternalStore(
    (listener) => subscribeKey(key, listener),
    () => current(key),
    () => null,
  );
  const value = raw === null ? fallback : parse(raw);
  const set = useCallback(
    (next: T) => {
      memory.set(key, next);
      writeLocal(key, next);
      for (const listener of listeners.get(key) ?? []) listener();
    },
    [key],
  );
  return [value, set];
}
