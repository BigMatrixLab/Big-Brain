"use client";

import { useSyncExternalStore } from "react";

/** The message box people get: the live editor ("rich") or the old text box ("plain"). */
export type ComposerPreference = "rich" | "plain";

export const COMPOSER_PREF_KEY = "bb:chat-composer";
const CHANGE_EVENT = "bb:chat-composer-change";

export interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function parseComposerPreference(raw: string | null | undefined): ComposerPreference {
  return raw === "plain" ? "plain" : "rich";
}

function defaultStorage(): PreferenceStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // blocked storage (private mode, policy)
  }
}

export function readComposerPreference(storage: PreferenceStorage | null = defaultStorage()): ComposerPreference {
  try {
    return parseComposerPreference(storage?.getItem(COMPOSER_PREF_KEY));
  } catch {
    return "rich";
  }
}

export function writeComposerPreference(value: ComposerPreference, storage: PreferenceStorage | null = defaultStorage()): void {
  try {
    storage?.setItem(COMPOSER_PREF_KEY, value);
  } catch {
    // Storage can be blocked; the choice then lasts until the page reloads.
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange); // another tab changed it
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** The saved choice, live: changing it in Settings switches open message boxes. */
export function useComposerPreference(): ComposerPreference {
  return useSyncExternalStore(subscribe, () => readComposerPreference(), () => "rich");
}
