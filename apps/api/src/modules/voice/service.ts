import { schema, type Db } from "@big-brain/db";
import type { VoicePerson, VoicePresencePerson, VoiceRoomSummary } from "@big-brain/types";
import { and, asc, inArray, isNull, eq } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { HttpError } from "../../common/errors";
import { apiOrigin, loadPersonRefs } from "../../common/people";
import type { RoomResult } from "../../durable/voice-room";
import { directoryStub, type RoomAccess } from "./access";

/** Unwraps a VoiceRoom RPC result into the shared error format. */
export function unwrap<T>(result: RoomResult<T>): T {
  if (result.ok) return result.value;
  throw new HttpError(result.code, result.message, result.status);
}

export function toSummary(access: RoomAccess, people: VoicePresencePerson[] | null): VoiceRoomSummary {
  return {
    roomId: access.meta.roomId,
    kind: access.meta.kind,
    name: access.meta.name,
    enabled: access.enabled,
    mode: access.meta.mode,
    conversationId: access.meta.conversationId,
    people: access.enabled ? (people ?? []) : [],
    canManage: access.canManage,
    canModerate: access.canModerate,
    canInvite: access.canInvite,
  };
}

/** Who is in several rooms: one call to the voice directory for all of them. */
export async function summaries(c: Context<AppEnv>, rooms: RoomAccess[]): Promise<VoiceRoomSummary[]> {
  const live = rooms.filter((r) => r.enabled).map((r) => r.meta.roomId);
  const people = live.length > 0 ? await directoryStub(c.env).read(live) : {};
  return rooms.map((r) => toSummary(r, people[r.meta.roomId] ?? null));
}

/** The viewer as the room shows them. One query. */
export async function voicePerson(c: Context<AppEnv>, userId: string): Promise<VoicePerson> {
  const ref = (await loadPersonRefs(c.var.db, apiOrigin(c), [userId])).get(userId);
  return { id: userId, name: ref?.name ?? "Someone", ...(ref?.avatarUrl ? { avatarUrl: ref.avatarUrl } : {}) };
}

/**
 * The voice channel each project has (the first by position that is turned on), as project id to
 * channel id. Projects without one are left out. No access check: callers decide who may join. (1 query)
 */
export async function channelsForProject(db: Db, projectIds: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (projectIds.length === 0) return out;
  const rows = await db
    .select({ id: schema.voiceRooms.id, projectId: schema.voiceRooms.projectId })
    .from(schema.voiceRooms)
    .where(and(inArray(schema.voiceRooms.projectId, [...projectIds]), eq(schema.voiceRooms.kind, "lounge"), eq(schema.voiceRooms.enabled, true), isNull(schema.voiceRooms.deletedAt)))
    .orderBy(asc(schema.voiceRooms.position), asc(schema.voiceRooms.createdAt), asc(schema.voiceRooms.id))
    .all();
  for (const r of rows) if (r.projectId && !out.has(r.projectId)) out.set(r.projectId, r.id);
  return out;
}
