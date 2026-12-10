"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Hand, Mic } from "lucide-react";
import { formatDate, formatTime } from "@big-brain/shared";
import type { VoiceChannelMeeting, VoicePerson } from "@big-brain/types";
import { firstName } from "@/shared/utils/names";
import { formatCountdown, posterPhase, spokenCountdown } from "../lib/poster";
import { api } from "@/shared/api/client";
import { cx } from "@big-brain/ui";
import { newcomers, posterRoster } from "../lib/poster-people";
import { Face } from "./face";
import { PosterFrame } from "./poster-frame";

const WELCOME_MS = 6000;

/** The countdown as two glass tiles, minutes and seconds, like an event countdown. */
function Tiles({ msLeft, size }: { msLeft: number; size: "lg" | "sm" }) {
  const [mm = "0", ss = "00"] = formatCountdown(msLeft).split(":");
  const cell = (value: string, unit: string) => (
    <div
      className={cx(
        "flex flex-col items-center rounded-card border border-separator bg-surface-raised/70 shadow-card backdrop-blur-md",
        size === "lg" ? "min-w-28 px-5 py-3 sm:min-w-36 sm:px-7 sm:py-4" : "min-w-16 px-3 py-1.5",
      )}
    >
      <span className={cx("font-mono tabular-nums leading-none text-accent-text", size === "lg" ? "type-hero text-5xl sm:text-7xl" : "type-figure-lg")}>{value.padStart(2, "0")}</span>
      <span className="type-label mt-1 text-text-muted">{unit}</span>
    </div>
  );
  return (
    <div className="flex items-center gap-2 sm:gap-3" aria-hidden>
      {cell(mm, "min")}
      <span className="type-hero font-mono text-accent-text motion-safe:animate-pulse">:</span>
      {cell(ss, "sec")}
    </div>
  );
}

function Names({ label, people, empty }: { label: string; people: VoicePerson[]; empty: string }) {
  return (
    <section className="min-w-0 flex-1 text-left" aria-label={label}>
      <h3 className="type-label m-0 mb-2 text-text-muted">
        {label} ({people.length})
      </h3>
      {people.length === 0 ? (
        <p className="type-meta m-0 text-text-muted">{empty}</p>
      ) : (
        <ul className="m-0 flex max-h-40 list-none flex-col gap-1.5 overflow-y-auto p-0">
          {people.map((p) => (
            <li key={p.id} className="type-ui flex min-w-0 items-center gap-2 text-text">
              <Face className="size-6 shrink-0 rounded-full" name={p.name} src={p.avatarUrl} />
              <span className="truncate">{p.name}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * The default waiting-room poster, like a YouTube premiere: title, start time, a countdown, who is invited and who
 * has joined, and a welcome line when someone arrives. Shows from 12 minutes before the start until it starts.
 */
export function MeetingPoster({ meeting, inRoom, myId }: { meeting: VoiceChannelMeeting; inRoom: VoicePerson[]; myId: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Welcome whoever arrives while the poster is up. The first look only records who is already here.
  const seen = useRef<Set<string> | null>(null);
  const [welcome, setWelcome] = useState<{ names: string; until: number } | null>(null);
  useEffect(() => {
    if (seen.current === null) {
      seen.current = new Set(inRoom.map((p) => p.id));
      return;
    }
    const fresh = newcomers(seen.current, inRoom, myId);
    for (const p of inRoom) seen.current.add(p.id);
    if (fresh.length === 0) return;
    const names = fresh.length <= 2 ? fresh.map((p) => firstName(p.name)).join(" and ") : `${firstName(fresh[0]!.name)} and ${fresh.length - 1} others`;
    setWelcome({ names, until: Date.now() + WELCOME_MS });
  }, [inRoom, myId]);

  // The organizer's own poster, when there is one. Until it loads, or if it fails, the default poster shows.
  const [custom, setCustom] = useState<string | null>(null);
  useEffect(() => {
    if (!meeting.hasPoster) return;
    let live = true;
    api.meetings
      .poster(meeting.id)
      .then((p) => live && setCustom(p.html))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [meeting.id, meeting.hasPoster]);

  const roster = useMemo(() => posterRoster(meeting.invited ?? [], inRoom), [meeting.invited, inRoom]);
  const here = [...roster.here, ...roster.guests];
  const me = inRoom.find((p) => p.id === myId);
  const state = posterPhase(meeting.start, now);
  if (state.phase !== "countdown") return null;

  const countdown = <Tiles msLeft={state.msLeft} size="sm" />;
  const heading = (
    <p className="bb-sr" role="status">
      {meeting.title}. {spokenCountdown(state.msLeft - (state.msLeft % 60_000))}
    </p>
  );
  const welcomeLine = (
    <p className="type-ui m-0 inline-flex min-h-6 items-center gap-1.5 text-text" role="status" aria-live="polite">
      <Hand className="bb-ico text-accent-text" aria-hidden />
      {welcome && welcome.until > now
        ? `Welcome, ${welcome.names}!`
        : me
          ? `Welcome, ${firstName(me.name)}. You are in the room, muted.`
          : "Join to be counted in. You will be muted."}
    </p>
  );
  const lists = (
    <div className="flex w-full flex-col gap-4 sm:flex-row sm:gap-6">
      <Names label="Joined" people={here} empty="Nobody has joined yet." />
      <Names label="Invited, not here yet" people={roster.waiting} empty="Everyone invited is here." />
    </div>
  );
  const micNote = (
    <p className="type-meta m-0 inline-flex items-center gap-1.5 text-text-muted">
      <Mic className="bb-ico" aria-hidden />
      Your microphone is off until you turn it on. The camera is only asked for if you turn it on.
    </p>
  );

  if (custom) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-4 text-center">
        {heading}
        <PosterFrame html={custom} label={`Poster for ${meeting.title}`}>
          {countdown}
        </PosterFrame>
        {welcomeLine}
        <div className="w-full rounded-card border border-separator bg-surface-raised px-6 py-4">{lists}</div>
        {micNote}
      </div>
    );
  }

  return (
    <div className="relative mx-auto w-full max-w-3xl overflow-hidden rounded-card border border-separator bg-surface-raised shadow-card">
      {/* Layered glow and a faint dot grid. Decoration only, tinted by the theme's accent. */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 -top-24 size-80 rounded-full bg-accent/25 blur-3xl" />
        <div className="absolute -bottom-28 -right-16 size-96 rounded-full bg-accent/15 blur-3xl" />
        <div className="absolute inset-0 text-text/10 [background-image:radial-gradient(circle_at_1px_1px,currentColor_1px,transparent_0)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom,black,transparent_75%)]" />
      </div>

      <div className="relative flex flex-col items-center gap-5 px-6 py-10 text-center sm:px-10">
        <span className="type-label inline-flex items-center gap-2 rounded-full border border-separator bg-surface-raised/70 px-3 py-1 text-accent-text backdrop-blur-md">
          <span className="relative flex size-2">
            <span className="absolute inline-flex size-full rounded-full bg-accent opacity-60 motion-safe:animate-ping" />
            <span className="relative inline-flex size-2 rounded-full bg-accent" />
          </span>
          Starting soon
        </span>

        <h2 className="type-hero m-0 max-w-2xl text-balance text-text">{meeting.title}</h2>
        <p className="type-ui m-0 inline-flex items-center gap-1.5 text-text-muted">
          <CalendarClock className="bb-ico" aria-hidden />
          {formatDate(meeting.start)} at {formatTime(meeting.start)}, Dhaka time
        </p>

        <Tiles msLeft={state.msLeft} size="lg" />
        {heading}

        {welcomeLine}

        <div className="w-full rounded-card border border-separator bg-surface-raised/70 p-4 backdrop-blur-md">{lists}</div>
        {micNote}
      </div>
    </div>
  );
}
