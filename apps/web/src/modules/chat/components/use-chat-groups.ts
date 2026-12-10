"use client";

import { useEffect, useState } from "react";
import type { ChatUserGroup } from "@big-brain/types";
import { api } from "@/shared/api/client";

/*
 * The user groups, loaded once and shared by every message and the composer. `refreshChatGroups` runs after the
 * groups dialog changes something, so open messages pick up a new @handle at once.
 */
let groups: ChatUserGroup[] = [];
let loaded = false;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((l) => l());
}

export function refreshChatGroups(): Promise<void> {
  loading = api.chat
    .groups()
    .then((list) => {
      groups = list;
      loaded = true;
      notify();
    })
    .catch(() => {
      // Keep what we have; the next use asks again.
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

export function useChatGroups(): ChatUserGroup[] {
  const [, bump] = useState(0);
  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    if (!loaded && !loading) void refreshChatGroups();
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return groups;
}
