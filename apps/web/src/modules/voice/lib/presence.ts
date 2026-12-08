"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { VoicePresencePerson } from "@big-brain/types";
import { api } from "@/shared/api/client";

/*
 * Who is in each voice channel and DM call, pushed by the server as it changes (/ws/voice/presence), so the chat
 * list shows joins, leaves, mutes and speaking at once instead of on the next poll. One socket for the whole tab,
 * opened while something on screen wants it. The server decides which rooms the socket hears about when it opens,
 * so the socket opens again when the list of rooms on screen changes (a new voice channel, a new DM).
 */

let rooms = new Map<string, VoicePresencePerson[]>();
const listeners = new Set<() => void>();
let stop: (() => void) | null = null;
let users = 0;
let watchedKey = "";

function emit(): void {
  for (const l of listeners) l();
}

function connect(): void {
  stop?.();
  stop = api.voice.connectPresence((event) => {
    const next = event.full ? new Map<string, VoicePresencePerson[]>() : new Map(rooms);
    for (const [id, people] of Object.entries(event.rooms)) next.set(id, people);
    rooms = next;
    emit();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Keeps the presence socket open while mounted. `roomIds` are the rooms on screen: when they change, the socket
 * opens again so the server includes the new ones.
 */
export function usePresenceFeed(enabled: boolean, roomIds: readonly string[]): void {
  const key = [...roomIds].sort().join(",");
  useEffect(() => {
    if (!enabled) return;
    users++;
    if (!stop || key !== watchedKey) {
      watchedKey = key;
      connect();
    }
    return () => {
      users--;
      if (users === 0) {
        stop?.();
        stop = null;
        watchedKey = "";
        rooms = new Map();
        emit();
      }
    };
  }, [enabled, key]);
}

/** The pushed people of a room, or undefined while the socket has said nothing about it. */
export function usePushedPresence(roomId: string): VoicePresencePerson[] | undefined {
  return useSyncExternalStore(
    subscribe,
    () => rooms.get(roomId),
    () => undefined,
  );
}
