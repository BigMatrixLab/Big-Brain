"use client";

import { useEffect, useState } from "react";
import { CalendarClock, Mic } from "lucide-react";
import { formatDate, formatTime } from "@big-brain/shared";
import type { VoiceChannelMeeting } from "@big-brain/types";
import { formatCountdown, posterPhase, spokenCountdown } from "../lib/poster";

/**
 * The waiting-room poster, like a YouTube premiere: the title, the start time and a countdown. It shows from 12
 * minutes before the meeting until it starts, to everyone who opens the room early. `onStart` runs once when the
 * countdown reaches zero.
 */
export function MeetingPoster({ meeting, inRoom, onStart }: { meeting: VoiceChannelMeeting; inRoom: number; onStart?: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const state = posterPhase(meeting.start, now);
  const live = state.phase === "countdown";

  useEffect(() => {
    if (!live && Date.parse(meeting.start) <= now && now - Date.parse(meeting.start) < 5000) onStart?.();
  }, [live, meeting.start, now, onStart]);

  if (state.phase !== "countdown") return null;
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 rounded-card border border-separator bg-surface-raised px-6 py-8 text-center shadow-card">
      <span className="type-label inline-flex items-center gap-1.5 text-accent-text">
        <CalendarClock className="bb-ico" aria-hidden />
        Meeting starts soon
      </span>
      <h2 className="type-page-title m-0 text-text">{meeting.title}</h2>
      <p className="type-ui m-0 text-text-muted">
        {formatDate(meeting.start)} at {formatTime(meeting.start)}, Dhaka time
      </p>
      <p className="type-hero m-0 font-mono tabular-nums text-accent-text" aria-hidden>
        {formatCountdown(state.msLeft)}
      </p>
      <p className="bb-sr" role="status" aria-live="polite">
        {spokenCountdown(state.msLeft - (state.msLeft % 60_000))}
      </p>
      <p className="type-meta m-0 inline-flex items-center gap-1.5 text-text-muted">
        <Mic className="bb-ico" aria-hidden />
        {inRoom === 0 ? "Nobody is here yet. You will join muted." : `${inRoom} ${inRoom === 1 ? "person is" : "people are"} here. You will join muted.`}
      </p>
    </div>
  );
}
