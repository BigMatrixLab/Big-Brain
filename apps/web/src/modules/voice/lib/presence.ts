"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { VoicePresencePerson } from "@big-brain/types";
import { api } from "@/shared/api/client";

/*
 * Who is in each voice channel and DM call, pushed by the server as it changes (/ws/voice/presence), so the chat
 * list shows joins, leaves, mutes and speaking at once instead of on the next poll. One socket for the whole tab,
 * opened while something on screen wants it. The server decides which rooms the socket hears about when it opens,
 * so the socket opens again when the list of rooms on screen changes (a new voice channel, a new DM). The socket
 * also says when the list of voice channels changed, so the list reloads at once (onChannelsChanged).
 *
 * Steady: what is known stays on screen while the socket opens again (the new socket's first message replaces it),
 * and a list that unmounts and mounts again in the same moment (a page change, a reload of the list) keeps the
 * socket instead of closing it and starting over empty.
 */

let rooms = new Map<string, VoicePresencePerson[]>();
const listeners = new Set<() => void>();
const channelWatchers = new Set<() => void>();
let stop: (() => void) | null = null;
let users = 0;
let watchedKey = "";
let closing: ReturnType<typeof setTimeout> | undefined;
/** How long the socket stays open with nothing on screen wanting it, in case something wants it again. */
const LINGER_MS = 3_000;

function emit(): void {
  for (const l of listeners) l();
}

/** Many browsers hear a change at once; a short random wait spreads their reloads. */
function channelsChanged(): void {
  setTimeout(() => {
    for (const w of channelWatchers) w();
  }, Math.random() * 800);
}

function connect(): void {
  stop?.();
  stop = api.voice.connectPresence((event) => {
    const next = event.full ? new Map<string, VoicePresencePerson[]>() : new Map(rooms);
    for (const [id, people] of Object.entries(event.rooms)) next.set(id, people);
    rooms = next;
    emit();
  }, channelsChanged);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Runs `watcher` when the server says the voice channel list changed. Returns the unsubscribe. */
export function onChannelsChanged(watcher: () => void): () => void {
  channelWatchers.add(watcher);
  return () => channelWatchers.delete(watcher);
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
    if (closing) {
      clearTimeout(closing);
      closing = undefined;
    }
    if (!stop || key !== watchedKey) {
      watchedKey = key;
      connect();
    }
    return () => {
      users--;
      if (users > 0) return;
      closing = setTimeout(() => {
        closing = undefined;
        if (users > 0) return;
        stop?.();
        stop = null;
        watchedKey = "";
        rooms = new Map();
        emit();
      }, LINGER_MS);
    };
  }, [enabled, key]);
}

/**
 * Takes a person out of a room's pushed list right away (they just left). The room's own push, which follows a
 * moment later, is the truth and replaces it.
 */
export function dropFromPresence(roomId: string, userId: string, everywhere = false): void {
  const people = rooms.get(roomId);
  if (!people || !people.some((p) => p.id === userId)) return;
  const next = new Map(rooms);
  next.set(roomId, withoutPerson(people, userId, everywhere));
  rooms = next;
  emit();
}

/** The room's people after `userId` left. Another device of theirs may still be there: one fewer device, still listed. */
export function withoutPerson(people: readonly VoicePresencePerson[], userId: string, everywhere = false): VoicePresencePerson[] {
  return people.flatMap((p) => (p.id !== userId ? [p] : !everywhere && p.devices > 1 ? [{ ...p, devices: p.devices - 1 }] : []));
}

/** The pushed people of a room, or undefined while the socket has said nothing about it. */
export function usePushedPresence(roomId: string): VoicePresencePerson[] | undefined {
  return useSyncExternalStore(
    subscribe,
    () => rooms.get(roomId),
    () => undefined,
  );
}
