import type { MeetingSummary, VoiceChannelMeeting } from "@big-brain/types";
import type { Db } from "@big-brain/db";
import { isAdmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { schema } from "@big-brain/db";
import { inArray } from "drizzle-orm";
import { meetingsInRange } from "../meetings/service";

/*
 * Meetings held in a voice channel: a meeting whose link is a Big Brain room ("/voice/?room=lng_...") uses that
 * voice channel. Its row shows the meeting while it is on and up to 12 hours before.
 */

const HOUR = 3_600_000;
/** How far ahead a meeting shows on its channel. */
export const MEETING_AHEAD_MS = 12 * HOUR;

/** The voice room a meeting link points at ("https://app/voice/?room=lng_x"), or null for any other link. */
export function roomIdOfLink(link: string | null | undefined): string | null {
  if (!link) return null;
  try {
    const url = new URL(link);
    if (url.pathname.replace(/\/+$/, "") !== "/voice") return null;
    return url.searchParams.get("room") || null;
  } catch {
    return null;
  }
}

/** For each voice channel, the meeting on now or soonest within 12 hours that the viewer can see. */
export async function channelMeetings(db: Db, viewer: Viewer, roomIds: readonly string[], now = Date.now()): Promise<Map<string, VoiceChannelMeeting>> {
  const out = new Map<string, VoiceChannelMeeting>();
  if (roomIds.length === 0) return out;
  const wanted = new Set(roomIds);
  const admin = isAdmin(viewer);
  const meetings: MeetingSummary[] = await meetingsInRange(db, now - MEETING_AHEAD_MS, now + MEETING_AHEAD_MS, "all", viewer);
  const live = meetings
    .filter((m) => m.status !== "cancelled" && Date.parse(m.end) > now && Date.parse(m.start) <= now + MEETING_AHEAD_MS)
    .filter((m) => admin || m.isInvited || m.isOrganizer)
    .sort((a, b) => a.start.localeCompare(b.start));
  const keys = live.map((m) => m.series?.id ?? m.id);
  const withPoster = new Set(
    keys.length === 0 ? [] : (await db.select({ k: schema.meetingPosters.meetingKey }).from(schema.meetingPosters).where(inArray(schema.meetingPosters.meetingKey, keys))).map((r) => r.k),
  );
  for (const m of live) {
    const roomId = roomIdOfLink(m.link);
    if (!roomId || !wanted.has(roomId) || out.has(roomId)) continue;
    const invited = [m.organizer, ...m.invitees.map((i) => i.person)].map((p) => ({ id: p.id, name: p.name, ...(p.avatarUrl ? { avatarUrl: p.avatarUrl } : {}) }));
    out.set(roomId, { id: m.id, title: m.title, start: m.start, end: m.end, invited, hasPoster: withPoster.has(m.series?.id ?? m.id) });
  }
  return out;
}
