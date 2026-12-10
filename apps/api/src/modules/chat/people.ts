import { schema, type Db } from "@big-brain/db";
import type { ChatPerson, ChatPresence } from "@big-brain/types";
import { BOT, BOT_ID, DEMO_PRESENCE, handleFor } from "./text";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { toRole } from "../../common/people";
import { chunk } from "./ids";

/*
 * People as chat shows them: role colour, mention handle and presence.
 * Presence comes from last activity (online under 5 minutes, away under 30);
 * with SEED_DEMO the mock's fixed presence is used so the demo looks the same.
 */

type UserRow = typeof schema.users.$inferSelect;
type RoleRow = typeof schema.roles.$inferSelect;

export const FORMER_MEMBER: ChatPerson["role"] = { id: "role_unknown", name: "Former member", color: "#6b7280", defaultLevel: "member" };

function presenceOf(user: UserRow, demo: boolean, now: number): ChatPresence {
  if (demo) return DEMO_PRESENCE[user.id] ?? "offline";
  const idle = now - (user.lastActiveAt ?? 0);
  return idle < 5 * 60_000 ? "online" : idle < 30 * 60_000 ? "away" : "offline";
}

export function toChatPerson(origin: string, user: UserRow, role: RoleRow, demo: boolean, now = Date.now()): ChatPerson {
  const person: ChatPerson = {
    id: user.id,
    name: user.name,
    role: toRole(role),
    handle: handleFor(user.name),
    presence: presenceOf(user, demo, now),
  };
  if (user.avatarFileId) person.avatarUrl = `${origin}/api/v1/people/${encodeURIComponent(user.id)}/avatar?v=${encodeURIComponent(user.avatarFileId)}`;
  return person;
}

/** ChatPersons by id. The Big-Matrix Ops bot is built in; unknown ids become "Former member". */
export async function loadChatPeople(db: Db, origin: string, ids: readonly string[], demo: boolean): Promise<Map<string, ChatPerson>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const out = new Map<string, ChatPerson>();
  const real = unique.filter((id) => id !== BOT_ID);
  const now = Date.now();
  for (const part of chunk(real)) {
    const rows = await db
      .select({ u: schema.users, r: schema.roles })
      .from(schema.users)
      .innerJoin(schema.roles, eq(schema.roles.id, schema.users.roleId))
      .where(inArray(schema.users.id, part))
      .all();
    for (const { u, r } of rows) out.set(u.id, toChatPerson(origin, u, r, demo, now));
  }
  for (const id of real) {
    if (!out.has(id)) out.set(id, { id, name: "Former member", role: FORMER_MEMBER, handle: "former", presence: "offline" });
  }
  if (unique.includes(BOT_ID)) out.set(BOT_ID, BOT);
  return out;
}

/** Every active person (for the DM picker and for finding @mentions). */
export async function loadActiveChatPeople(db: Db, origin: string, demo: boolean): Promise<ChatPerson[]> {
  const now = Date.now();
  const rows = await db
    .select({ u: schema.users, r: schema.roles })
    .from(schema.users)
    .innerJoin(schema.roles, eq(schema.roles.id, schema.users.roleId))
    .where(eq(schema.users.status, "active"))
    .all();
  return rows.map(({ u, r }) => toChatPerson(origin, u, r, demo, now));
}

/** Active people as { id, name }, the candidates parseMentions matches handles against. */
/** Live groups with their active members, for expanding "@leads" into people. Two queries. */
export async function loadMentionGroups(db: Db): Promise<{ handle: string; memberIds: string[] }[]> {
  const groups = await db.select({ id: schema.userGroups.id, handle: schema.userGroups.handle }).from(schema.userGroups).where(isNull(schema.userGroups.deletedAt)).all();
  if (groups.length === 0) return [];
  const members = await db
    .select({ groupId: schema.userGroupMembers.groupId, userId: schema.userGroupMembers.userId })
    .from(schema.userGroupMembers)
    .innerJoin(schema.users, eq(schema.users.id, schema.userGroupMembers.userId))
    .where(and(isNull(schema.userGroupMembers.removedAt), eq(schema.users.status, "active")))
    .all();
  return groups.map((x) => ({ handle: x.handle, memberIds: members.filter((m) => m.groupId === x.id).map((m) => m.userId) }));
}

export async function loadMentionCandidates(db: Db): Promise<{ id: string; name: string }[]> {
  return db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(eq(schema.users.status, "active")).all();
}
