"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Lock, Timer, Volume2 } from "lucide-react";
import type { VoiceChannel } from "@big-brain/types";
import { cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { formatTime } from "@big-brain/shared";
import { channelMeetingState, formatCountdown } from "../lib/poster";
import { useViewer } from "@/shared/session/viewer";
import { canMovePeople, usePersonDrop } from "../lib/person-drag";
import { onChannelsChanged, usePushedPresence } from "../lib/presence";

// Who is inside is pushed by the presence socket, and so is any change to the list itself (a room made, renamed,
// moved, removed or switched off). The minute's check only catches up on what a dropped socket missed (meeting times).
const POLL_MS = 60_000;

const NO_CHANNELS: VoiceChannel[] = [];

/**
 * The voice channels the viewer can join, each with who is inside, for Chat's categories (Discord style,
 * approved voice.html section 3). The list stays on screen while it refreshes, and through a failed refresh, so the
 * Meetings section never blanks: it changes in place when the server says the list changed, when the tab comes
 * back into view, and once a minute. `loaded`: false only until the first list arrives.
 */
export function useVoiceChannels(configured: boolean): { items: VoiceChannel[]; loaded: boolean; reload: () => void } {
  const channels = useResource(() => (configured ? api.voice.channels() : Promise.resolve([])), [configured], { keepOnReload: true });
  const { reload } = channels;
  useEffect(() => {
    if (!configured) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, POLL_MS);
    const back = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", back);
    const off = onChannelsChanged(reload);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", back);
      off();
    };
  }, [configured, reload]);
  return { items: channels.status === "ready" ? channels.data : NO_CHANNELS, loaded: channels.status !== "loading", reload };
}

/** One voice channel row. Opening it shows who is inside and Join; nobody joins by accident. */
export function VoiceChannelRow({ channel, active, inside, liveCount }: { channel: VoiceChannel; active: boolean; inside: boolean; liveCount: number | null }) {
  // The room you are in counts from the live connection; the others from the presence socket.
  const pushed = usePushedPresence(channel.id);
  const count = liveCount ?? pushed?.length ?? channel.summary.people.length;
  const meeting = channel.meeting;
  const meetingOn = meeting ? Date.parse(meeting.start) <= Date.now() : false;
  const off = !channel.enabled;
  // Admins and Superadmins drop a person here to move them into this room.
  const { viewer } = useViewer();
  const drop = usePersonDrop(channel.id, channel.name, canMovePeople(viewer.level) && !off);
  return (
    <Link
      {...drop.props}
      href={routes.voice(channel.id)}
      scroll={false}
      className={cx("bb-vc-ch", active && "is-open", count > 0 && "is-live", drop.over && "is-drop")}
      aria-current={active ? "page" : undefined}
      aria-label={`Meeting room ${channel.name}${channel.inviteOnly ? ", only chosen people" : ""}${channel.projectName && channel.projectName !== channel.name ? `, ${channel.projectName}` : ""}, ${off ? "switched off" : count === 0 ? "empty" : `${count} in the room`}${inside ? ", you are in it" : ""}${meeting ? `, meeting ${meeting.title} ${meetingOn ? "now" : `at ${formatTime(meeting.start)}`}` : ""}`}
      data-voice-id={channel.id}
    >
      <Volume2 className="bb-ico" aria-hidden />
      <span className="bb-vc-ch__name">{channel.name}</span>
      {channel.inviteOnly ? <Lock className="bb-ico bb-vc-ch__lock" aria-label="Only chosen people" /> : null}
      {meeting ? <MeetingChip title={meeting.title} start={meeting.start} /> : null}
      <span className="bb-vc-word">{off ? "Off" : count === 0 ? "Empty" : count}</span>
    </Link>
  );
}

/**
 * The meeting booked in a voice channel. More than 10 minutes ahead it shows the start time. From the first join alert
 * (10 minutes before) it counts down second by second, and at the start it says "Meeting now".
 */
function MeetingChip({ title, start }: { title: string; start: string }) {
  const startMs = Date.parse(start);
  const [now, setNow] = useState(() => Date.now());
  const state = channelMeetingState(startMs, now);
  const counting = state.kind === "countdown";
  useEffect(() => {
    // A tick a second while counting down; otherwise often enough to switch to the countdown on time.
    const t = setInterval(() => setNow(Date.now()), counting ? 1000 : 15_000);
    return () => clearInterval(t);
  }, [counting]);
  if (state.kind === "countdown") {
    return (
      <span className="bb-vc-ch__meet is-soon" title={`Meeting: ${title}`}>
        <Timer className="bb-ico" aria-hidden />
        Starts in {formatCountdown(state.msLeft)}
      </span>
    );
  }
  return (
    <span className="bb-vc-ch__meet" title={`Meeting: ${title}`}>
      {state.kind === "now" ? "Meeting now" : formatTime(start)}
    </span>
  );
}
