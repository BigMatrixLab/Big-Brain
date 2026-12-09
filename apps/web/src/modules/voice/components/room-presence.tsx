"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Headphones, MicOff, Phone, Video } from "lucide-react";
import type { VoicePresencePerson, VoiceRoomSummary } from "@big-brain/types";
import { IconButton } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { canMovePeople, personDragProps } from "../lib/person-drag";
import { roomPeople } from "../lib/people";
import { usePushedPresence } from "../lib/presence";
import { Face } from "./face";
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
  const { viewer } = useViewer();
  // Admins and Superadmins drag someone from here onto another meeting room to move them.
  const movable = canMovePeople(viewer.level) && conversationId.startsWith("lng_");
  const pushed = usePushedPresence(conversationId);
  const live = snap.roomId === conversationId && snap.room ? roomPeople(snap.room, "") : null;
  // The room you are in shows its live state; others what the presence socket pushed, else the last list.
  const people: VoicePresencePerson[] = live
    ? live.map((p) => ({ ...p.person, speaking: p.speaking, muted: p.muted, camera: !!p.cameraDevice, sharing: !!p.liveDevice, devices: p.devices.length }))
    : (pushed ?? summary?.people ?? []);
  if (people.length === 0) return null;
  return (
    <ul className="bb-vc-in" aria-label={`In the voice room, ${people.length}`}>
      {people.map((p) => (
        <li key={p.id} {...personDragProps(movable && p.id !== viewer.id, { userId: p.id, name: p.name, fromRoomId: conversationId })}>
          <Face className={`bb-vc-face bb-vc-face--sm${p.speaking ? " is-speaking" : ""}`} name={p.name} src={p.avatarUrl} />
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

/**
 * The conversation header's call buttons, for direct messages only. Text channels have no
 * room of their own: voice lives in the Voice channels list (Discord style, decided 25 Nov 2026).
 */
export function VoiceHeaderButtons({ conversationId, kind, archived }: { conversationId: string; kind: "project" | "company" | "private" | "dm"; archived: boolean }) {
  const { snap, startCall } = useVoice();
  const router = useRouter();
  if (archived || kind !== "dm") return null;
  const inThisRoom = snap.roomId === conversationId && snap.phase !== "idle";
  if (inThisRoom) {
    return (
      <Link className="bb-btn bb-btn--icon bb-btn--ghost" href={routes.voice(conversationId)} aria-label="Open the call" title="Open the call">
        <Headphones className="bb-ico" aria-hidden />
      </Link>
    );
  }
  // One button for voice and video: the call starts with the camera off, and the camera button inside turns it on.
  // It opens the call at once, as the profile's Call button and Instant meeting do.
  const start = () => {
    router.push(routes.voice(conversationId), { scroll: false });
    void startCall(conversationId, false);
  };
  return <IconButton label="Start a call" tooltip="Start a call. You can turn your camera on in the call." icon={Phone} onClick={start} />;
}
