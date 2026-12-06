import type { MeetingSummary } from "@big-brain/types";
import { startsSoonLabel } from "@/modules/meetings/lib/time";
import { roomIdFromLink } from "@/modules/voice/lib/room-link";

/** The project's online meeting that is on now or starts within the hour, soonest first. */
export function joinableMeeting(meetings: readonly MeetingSummary[], now: number): MeetingSummary | null {
  return (
    [...meetings]
      .filter((m) => m.status !== "cancelled" && m.kind === "online" && !!m.link && startsSoonLabel(m.start, m.end, now) !== null)
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0] ?? null
  );
}

export type MeetingTarget =
  | { kind: "room"; roomId: string; title: string; detail: string }
  | { kind: "external"; href: string; title: string; detail: string }
  | { kind: "meetings"; href: string };

/**
 * Where Join meeting goes from a project channel: the meeting on now or within the hour (its voice
 * channel in Chat, or its outside call link), else the project's voice channel, else the project's
 * Meetings tab.
 */
export function meetingTarget(
  /** The project's Meetings tab. */
  meetingsHref: string,
  meetings: readonly MeetingSummary[],
  voiceChannel: { id: string; name: string } | null,
  now: number,
): MeetingTarget {
  const meeting = joinableMeeting(meetings, now);
  if (meeting?.link) {
    const detail = startsSoonLabel(meeting.start, meeting.end, now) ?? "";
    const roomId = roomIdFromLink(meeting.link);
    return roomId ? { kind: "room", roomId, title: meeting.title, detail } : { kind: "external", href: meeting.link, title: meeting.title, detail };
  }
  if (voiceChannel) return { kind: "room", roomId: voiceChannel.id, title: voiceChannel.name, detail: "Project voice channel" };
  return { kind: "meetings", href: meetingsHref };
}
