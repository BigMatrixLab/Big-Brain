"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Lock, Volume2 } from "lucide-react";
import type { VoiceChannel } from "@big-brain/types";
import { cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { formatTime } from "@big-brain/shared";
import { useViewer } from "@/shared/session/viewer";
import { canMovePeople, usePersonDrop } from "../lib/person-drag";
import { usePushedPresence } from "../lib/presence";

// Who is inside comes from the presence socket; the list itself (names, meetings) is checked once a minute.
const POLL_MS = 60_000;

/**
 * The voice channels the viewer can join, each with who is inside, for Chat's categories (Discord style,
 * approved voice.html section 3). Checks the list once a minute while the tab is visible; who is inside is pushed. Empty while voice is off.
 */
export function useVoiceChannels(configured: boolean): { items: VoiceChannel[]; reload: () => void } {
  const channels = useResource(() => (configured ? api.voice.channels() : Promise.resolve([])), [configured]);
  const { reload } = channels;
  useEffect(() => {
    if (!configured) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, POLL_MS);
    return () => clearInterval(t);
  }, [configured, reload]);
  return { items: channels.status === "ready" ? channels.data : [], reload };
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
      {meeting ? (
        <span className="bb-vc-ch__meet" title={`Meeting: ${meeting.title}`}>
          {meetingOn ? "Meeting now" : formatTime(meeting.start)}
        </span>
      ) : null}
      <span className="bb-vc-word">{off ? "Off" : count === 0 ? "Empty" : count}</span>
    </Link>
  );
}
