"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Headphones, MicOff, Phone, Video } from "lucide-react";
import type { VoicePresencePerson, VoiceRoomSummary } from "@big-brain/types";
import { Button, IconButton } from "@big-brain/ui";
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

/** How many people are in a channel's huddle, as last listed. Zero when none. Channels register through `useRoomPresence`. */
export function useHuddleCount(conversationId: string): number {
  return useSyncExternalStore(subscribe, () => rooms.get(conversationId)?.people.length ?? 0, () => 0);
}

/** The conversation header's call buttons: Start a call in a DM, Start or Join a huddle in a channel. */
export function VoiceHeaderButtons({ conversationId, kind, archived }: { conversationId: string; kind: "project" | "company" | "private" | "dm"; archived: boolean }) {
  const { snap, startCall, joinRoom, status } = useVoice();
  const router = useRouter();
  const huddle = kind !== "dm";
  const listed = useRoomPresence([conversationId], huddle && !archived && !!status?.configured);
  const waiting = listed.get(conversationId)?.people.length ?? 0;
  if (archived) return null;
  if (huddle && !status?.configured) return null;
  const inThisRoom = snap.roomId === conversationId && snap.phase !== "idle";
  if (inThisRoom) {
    return (
      <Link className="bb-btn bb-btn--icon bb-btn--ghost" href={routes.voice(conversationId)} aria-label={huddle ? "Open the meeting" : "Open the call"} title={huddle ? "Open the meeting" : "Open the call"}>
        <Headphones className="bb-ico" aria-hidden />
      </Link>
    );
  }
  if (huddle) {
    const go = () => {
      router.push(routes.voice(conversationId), { scroll: false });
      void joinRoom(conversationId);
    };
    if (waiting > 0) {
      const people = `${waiting} ${waiting === 1 ? "person" : "people"}`;
      return (
        <Button size="sm" variant="secondary" icon={Headphones} aria-label={`Meeting in progress, ${people}. Join`} onClick={go}>
          <span className="hidden sm:inline">Meeting, {people}. </span>Join
        </Button>
      );
    }
    return <IconButton label="Start a meeting" tooltip="Start a meeting: a voice room for this channel." icon={Headphones} onClick={go} />;
  }
  // One button for voice and video: the call starts with the camera off, and the camera button inside turns it on.
  // It opens the call at once, as the profile's Call button and Instant meeting do.
  const start = () => {
    router.push(routes.voice(conversationId), { scroll: false });
    void startCall(conversationId, false);
  };
  return <IconButton label="Start a call" tooltip="Start a call." icon={Phone} onClick={start} />;
}
