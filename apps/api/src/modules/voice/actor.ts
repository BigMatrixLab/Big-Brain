import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { forbidden, notFound } from "../../common/errors";
import { isSuperadmin } from "../../common/permissions";
import { requireViewer, type Viewer } from "../../common/session";
import { requireRoom, type RoomAccess } from "./access";
import { describeGuestRoom, isGuestRoom, meetingById, meetingState, verifyGuestToken } from "./guest";
import { voicePerson } from "./service";
import type { VoicePerson } from "@big-brain/types";

/** Who is calling a room route: a signed-in person, or a guest holding a meeting token. */
export interface RoomActor {
  userId: string;
  name: string;
  guest: boolean;
  /** Null for a guest. */
  viewer: Viewer | null;
  access: RoomAccess;
}

/** The guest token: the X-Guest-Token header on API calls, ?guest= on the socket (browsers cannot set headers there). */
export function guestTokenOf(c: Context<AppEnv>): string | undefined {
  return c.req.header("x-guest-token") ?? c.req.query("guest") ?? undefined;
}

/**
 * Resolves the caller of /v1/voice/rooms/:id/* and the room socket. Rooms of guest meetings accept a guest token
 * (admitted, for this meeting only, meeting not ended) or a signed-in person; every other room needs a signed-in
 * person and the usual room rules.
 */
export async function requireRoomActor(c: Context<AppEnv>, roomId: string): Promise<RoomActor> {
  if (!isGuestRoom(roomId)) {
    const viewer = requireViewer(c);
    const access = await requireRoom(c, viewer, roomId);
    return { userId: viewer.id, name: viewer.name, guest: false, viewer, access };
  }
  const token = guestTokenOf(c);
  if (token) {
    const claims = await verifyGuestToken(c.env.AUTH_SECRET, token);
    if (!claims || claims.m !== roomId) forbidden("This meeting link expired. Open the link again to rejoin.");
    if (claims.a !== 1) forbidden("The host has not let you in yet.");
    const row = await meetingById(c.var.db, roomId);
    if (!row) notFound("That meeting");
    if (meetingState(row) === "ended") forbidden("This meeting has ended.");
    return { userId: claims.g, name: claims.n, guest: true, viewer: null, access: describeGuestRoom(row, { host: false, moderator: false }) };
  }
  const viewer = requireViewer(c);
  if (viewer.status !== "active") forbidden("Your account is not active.");
  const row = await meetingById(c.var.db, roomId);
  if (!row) notFound("That meeting");
  return { userId: viewer.id, name: viewer.name, guest: false, viewer, access: describeGuestRoom(row, { host: row.hostId === viewer.id, moderator: isSuperadmin(viewer) }) };
}

/** The caller as the room shows them. A guest costs no query. */
export async function actorPerson(c: Context<AppEnv>, actor: RoomActor): Promise<VoicePerson> {
  return actor.guest ? { id: actor.userId, name: actor.name } : voicePerson(c, actor.userId);
}
