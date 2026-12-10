import { schema } from "@big-brain/db";
import { USER_GROUP_MAX_MEMBERS, type ChatUserGroup } from "@big-brain/types";
import { userGroupCreateInput, userGroupUpdateInput } from "@big-brain/validation";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import { conflict, invalid, notFound } from "../../common/errors";
import { requireViewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import { newId } from "../../lib/ids";
import { handleFor } from "./text";

/*
 * User groups: "@leads" mentions a set of people. Anyone signed in may create and change groups (the team's choice,
 * docs/01-product/chat-roadmap-plan.md section 11); every change is audited. Mentions are expanded to people by the
 * conversation's Durable Object (see loadMentionGroups), so a group mention notifies only members who can see the channel.
 */
export const groupRoutes = new Hono<AppEnv>();

const g = schema.userGroups;
const gm = schema.userGroupMembers;

async function loadGroups(db: import("@big-brain/db").Db, ids?: string[]): Promise<ChatUserGroup[]> {
  const groups = await db.select().from(g).where(ids ? and(isNull(g.deletedAt), inArray(g.id, ids)) : isNull(g.deletedAt)).orderBy(g.handle).all();
  if (groups.length === 0) return [];
  const members = await db
    .select({ groupId: gm.groupId, userId: gm.userId })
    .from(gm)
    .innerJoin(schema.users, eq(schema.users.id, gm.userId))
    .where(and(isNull(gm.removedAt), eq(schema.users.status, "active"), inArray(gm.groupId, groups.map((x) => x.id))))
    .all();
  return groups.map((x) => ({ id: x.id, name: x.name, handle: x.handle, createdBy: x.createdBy, memberIds: members.filter((m) => m.groupId === x.id).map((m) => m.userId) }));
}

/** Everyone given must be an active person. */
async function checkMembers(db: import("@big-brain/db").Db, ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return unique;
  if (unique.length > USER_GROUP_MAX_MEMBERS) invalid(`A group can have up to ${USER_GROUP_MAX_MEMBERS} people.`);
  const rows = await db.select({ id: schema.users.id }).from(schema.users).where(and(inArray(schema.users.id, unique), eq(schema.users.status, "active"))).all();
  if (rows.length !== unique.length) invalid("Some of those people cannot be added.", { memberIds: "Choose active people." });
  return unique;
}

groupRoutes.get("/v1/chat/groups", async (c) => {
  requireViewer(c);
  return c.json(await loadGroups(c.var.db));
});

groupRoutes.post("/v1/chat/groups", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const input = await parseBody(c, userGroupCreateInput);
  const taken = await db.select({ id: g.id }).from(g).where(and(eq(g.handle, input.handle), isNull(g.deletedAt))).get();
  if (taken) conflict(`@${input.handle} is already a group. Pick another name.`);
  // A person's own mention (their first name) is taken too.
  const people = await db.select({ name: schema.users.name }).from(schema.users).where(eq(schema.users.status, "active")).all();
  if (people.some((p) => handleFor(p.name).toLowerCase() === input.handle)) conflict(`@${input.handle} is a person's name. Pick another.`);
  const memberIds = await checkMembers(db, input.memberIds);
  const now = Date.now();
  const id = newId("grp", now);
  await db.batch([
    db.insert(g).values({ id, name: input.name, handle: input.handle, createdBy: viewer.id, createdAt: now }),
    ...(memberIds.length ? [db.insert(gm).values(memberIds.map((userId) => ({ groupId: id, userId, addedAt: now })))] : []),
    auditInsert(db, c, { actorId: viewer.id, action: "chat.group_created", target: { type: "user_group", id, label: `@${input.handle}` }, details: `Created the group @${input.handle} with ${memberIds.length} ${memberIds.length === 1 ? "person" : "people"}.` }),
  ]);
  return c.json((await loadGroups(db, [id]))[0] as ChatUserGroup, 201);
});

groupRoutes.patch("/v1/chat/groups/:id", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const id = c.req.param("id");
  const group = await db.select().from(g).where(and(eq(g.id, id), isNull(g.deletedAt))).get();
  if (!group) notFound("That group");
  const input = await parseBody(c, userGroupUpdateInput);
  const now = Date.now();
  const statements = [];
  if (input.name !== undefined) statements.push(db.update(g).set({ name: input.name }).where(eq(g.id, id)));
  let added = 0;
  let removed = 0;
  if (input.memberIds !== undefined) {
    const wanted = new Set(await checkMembers(db, input.memberIds));
    const current = await db.select({ userId: gm.userId, removedAt: gm.removedAt }).from(gm).where(eq(gm.groupId, id)).all();
    const live = new Set(current.filter((m) => m.removedAt === null).map((m) => m.userId));
    const known = new Set(current.map((m) => m.userId));
    const toAdd = [...wanted].filter((u) => !live.has(u));
    const toRemove = [...live].filter((u) => !wanted.has(u));
    added = toAdd.length;
    removed = toRemove.length;
    for (const userId of toAdd) {
      statements.push(
        known.has(userId)
          ? db.update(gm).set({ removedAt: null, addedAt: now }).where(and(eq(gm.groupId, id), eq(gm.userId, userId)))
          : db.insert(gm).values({ groupId: id, userId, addedAt: now }),
      );
    }
    if (toRemove.length) statements.push(db.update(gm).set({ removedAt: now }).where(and(eq(gm.groupId, id), inArray(gm.userId, toRemove))));
  }
  statements.push(
    auditInsert(db, c, { actorId: viewer.id, action: "chat.group_changed", target: { type: "user_group", id, label: `@${group.handle}` }, details: `Changed the group @${group.handle}${input.name !== undefined ? `, renamed to ${input.name}` : ""}${added || removed ? `, ${added} added and ${removed} removed` : ""}.` }),
  );
  await db.batch(statements as [(typeof statements)[number], ...(typeof statements)[number][]]);
  return c.json((await loadGroups(db, [id]))[0] as ChatUserGroup);
});

groupRoutes.delete("/v1/chat/groups/:id", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const id = c.req.param("id");
  const group = await db.select().from(g).where(and(eq(g.id, id), isNull(g.deletedAt))).get();
  if (!group) notFound("That group");
  await db.batch([
    db.update(g).set({ deletedAt: Date.now(), deletedBy: viewer.id }).where(eq(g.id, id)),
    auditInsert(db, c, { actorId: viewer.id, action: "chat.group_deleted", target: { type: "user_group", id, label: `@${group.handle}` }, details: `Deleted the group @${group.handle}.` }),
  ]);
  return c.body(null, 204);
});
