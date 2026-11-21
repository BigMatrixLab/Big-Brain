"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { Headphones, MicOff, Monitor, Phone, Video } from "lucide-react";
import type { VoicePresencePerson, VoiceRoomSummary } from "@big-brain/types";
import { IconButton } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { roomPeople } from "../lib/people";
import { initials } from "../lib/format";
import { useVoice } from "./voice-provider";

/*
 * Presence in the chat list without joining (plan, section 6): who is in each
 * conversation's room. One shared poll for every list on screen, once a minute
 * while the tab is visible (the server answers from the voice directory with a
 * single Durable Object request).
 */

const POLL_MS = 60_000;
let rooms = new Map<string, VoiceRoomSummary>();
let wanted: string[] = [];
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let users = 0;

async function refresh(): Promise<void> {
  if (wanted.length === 0 || (typeof document !== "undefined" && document.visibilityState === "hidden")) return;
  try {
    const items = await api.voice.rooms(wanted.slice(0, 40));
    rooms = new Map(items.map((r) => [r.roomId, r]));
    for (const l of listeners) l();
  } catch {
    // Keep the last presence; the next poll tries again.
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Who is in the rooms of these conversations. */
export function useRoomPresence(conversationIds: string[], enabled: boolean): Map<string, VoiceRoomSummary> {
  const key = conversationIds.join(",");
  const value = useSyncExternalStore(subscribe, () => rooms, () => rooms);
  useEffect(() => {
    if (!enabled || key === "") return;
    const ids = key.split(",");
    const before = wanted.join(",");
    wanted = [...new Set([...ids, ...wanted])].slice(0, 40);
    users++;
    if (wanted.join(",") !== before || users === 1) void refresh();
    timer ??= setInterval(() => void refresh(), POLL_MS);
    return () => {
      users--;
      if (users === 0 && timer) {
        clearInterval(timer);
        timer = undefined;
      }
    };
  }, [key, enabled]);
  return value;
}

function Word({ p }: { p: VoicePresencePerson }) {
  if (p.sharing) return <span className="bb-vc-live bb-vc-live--sm">Live</span>;
  if (p.speaking) return <span className="bb-vc-word bb-vc-word--speak">Speaking</span>;
  if (p.muted)
    return (
      <span className="bb-vc-word bb-vc-word--muted">
        <MicOff className="bb-ico" aria-hidden />
        Muted
      </span>
    );
  if (p.camera) return <Video className="bb-ico" aria-label="Camera on" />;
  return null;
}

/** The people in a conversation's room, under its row in the chat list. The room the viewer is in shows live state. */
export function RoomPresence({ conversationId, summary }: { conversationId: string; summary: VoiceRoomSummary | undefined }) {
  const { snap } = useVoice();
  const live = snap.roomId === conversationId && snap.room ? roomPeople(snap.room, "") : null;
  const people: VoicePresencePerson[] = live
    ? live.map((p) => ({ ...p.person, speaking: p.speaking, muted: p.muted, camera: !!p.cameraDevice, sharing: !!p.liveDevice, devices: p.devices.length }))
    : (summary?.people ?? []);
  if (people.length === 0) return null;
  return (
    <ul className="bb-vc-in" aria-label={`In the voice room, ${people.length}`}>
      {people.map((p) => (
        <li key={p.id}>
          <span className={`bb-vc-face bb-vc-face--sm${p.speaking ? " is-speaking" : ""}`} aria-hidden>
            {initials(p.name)}
          </span>
          <span className="bb-vc-in__name">
            {p.name}
            {p.devices > 1 ? ` · ${p.devices} devices` : ""}
          </span>
          <Word p={p} />
        </li>
      ))}
    </ul>
  );
}

/** The conversation header's voice buttons: join the channel's room, or call in a DM. */
export function VoiceHeaderButtons({ conversationId, kind, archived }: { conversationId: string; kind: "project" | "company" | "private" | "dm"; archived: boolean }) {
  const { snap, joinRoom, startCall } = useVoice();
  if (archived) return null;
  const inThisRoom = snap.roomId === conversationId && snap.phase !== "idle";
  if (kind === "dm") {
    if (inThisRoom) {
      return (
        <Link className="bb-btn bb-btn--icon bb-btn--ghost" href={routes.voice(conversationId)} aria-label="Open the call" title="Open the call">
          <Headphones className="bb-ico" aria-hidden />
        </Link>
      );
    }
    return (
      <>
        <IconButton label="Start voice call" icon={Phone} onClick={() => void startCall(conversationId, false)} />
        <IconButton label="Start video call" icon={Video} className="hidden sm:inline-flex" onClick={() => void startCall(conversationId, true)} />
      </>
    );
  }
  return (
    <>
      <IconButton label={inThisRoom ? "You are in this voice room" : "Join voice room"} icon={Headphones} pressed={inThisRoom} onClick={() => (inThisRoom ? undefined : void joinRoom(conversationId))} />
      <Link className="bb-btn bb-btn--icon bb-btn--ghost hidden sm:inline-flex" href={routes.voice(conversationId)} aria-label="Open voice room" title="Open voice room">
        <Monitor className="bb-ico" aria-hidden />
      </Link>
    </>
  );
}
