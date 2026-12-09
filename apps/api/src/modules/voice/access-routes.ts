import { schema, type Db } from "@big-brain/db";
import type { VoiceAudience, VoiceRoomAccess } from "@big-brain/types";
import { voiceRoomAccessInput } from "@big-brain/validation";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import { invalid, notFound } from "../../common/errors";
import { apiOrigin, loadPersonRefs, refOrPlaceholder } from "../../common/people";
import { requireLevel, type Viewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import { announceVoiceChannels, canSeeChannel, loadSettings, requireRoom, roomStub, type ChannelViewer, type SettingsRow } from "./access";

/*
 * Who may use a meeting room (voice channel), for Admins and Superadmins: its audience (everyone, Company, Lab,
 * one project's members, or only chosen people), and a block list that keeps people out whatever the audience.
 * A change is audited, and anyone inside who may no longer use the room is disconnected at once.
 */
export const accessRoutes = new Hono<AppEnv>();

const AUDIENCE_WORDS: Record<VoiceAudience, string> = {
  everyone: "everyone",
  solutions: "Company people",
  lab: "Lab people",
  project: "the project's members",
  people: "chosen people only",
};

function audienceOf(row: Pick<SettingsRow, "inviteOnly" | "projectId" | "entityScope">): VoiceAudience {
  if (row.inviteOnly) return "people";
  if (row.projectId) return "project";
  return row.entityScope ?? "everyone";
}

async function loadLounge(c: Context<AppEnv>, viewer: Viewer, roomId: string): Promise<SettingsRow> {
  // requireRoom checks the room exists and the Admin may use it; Admins and Superadmins always may unless blocked.
  const access = await requireRoom(c, viewer, roomId);
  if (access.meta.kind !== "lounge") notFound("That meeting room");
  const row = (await loadSettings(c.var.db, [roomId])).get(roomId);
  if (!row) notFound("That meeting room");
  return row;
}

async function describe(c: Context<AppEnv>, viewer: Viewer, row: SettingsRow): Promise<VoiceRoomAccess> {
  const db = c.var.db;
  const [rules, superadmins] = await Promise.all([
    db.select().from(schema.voiceRoomPeople).where(eq(schema.voiceRoomPeople.roomId, row.id)).all(),
    db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.permissionLevel, "superadmin")).all(),
  ]);
  const refs = await loadPersonRefs(db, apiOrigin(c), rules.map((r) => r.userId));
  const project = row.projectId ? await db.select({ name: schema.projects.name }).from(schema.projects).where(eq(schema.projects.id, row.projectId)).get() : undefined;
  const byName = (ids: string[]) => ids.map((id) => refOrPlaceholder(refs, id)).sort((a, b) => a.name.localeCompare(b.name));
  return {
    roomId: row.id,
    audience: audienceOf(row),
    projectId: row.projectId,
    projectName: project?.name ?? null,
    allowed: byName(rules.filter((r) => r.rule === "allow").map((r) => r.userId)),
    blocked: byName(rules.filter((r) => r.rule === "block").map((r) => r.userId)),
    cannotBlockIds: [...new Set([viewer.id, ...superadmins.map((u) => u.id)])],
  };
}

/**
 * Whether each of these people may still use the room under its new rules, with the same check as joining
 * (canSeeChannel). Four queries however many people are inside.
 */
async function stillAllowed(db: Db, row: SettingsRow, userIds: string[], rules: Map<string, "allow" | "block">): Promise<Map<string, boolean>> {
  const out = new Map<string, boolean>();
  if (userIds.length === 0) return out;
  const [users, members, entities] = await Promise.all([
    db.select({ id: schema.users.id, level: schema.users.permissionLevel, status: schema.users.status }).from(schema.users).where(inArray(schema.users.id, userIds)).all(),
    row.projectId
      ? db
          .select({ userId: schema.projectMembers.userId, role: schema.projectMembers.projectRole })
          .from(schema.projectMembers)
          .where(and(eq(schema.projectMembers.projectId, row.projectId), inArray(schema.projectMembers.userId, userIds), isNull(schema.projectMembers.removedAt)))
          .all()
      : Promise.resolve([]),
    row.entityScope ? db.select({ userId: schema.userEntities.userId, entityId: schema.userEntities.entityId }).from(schema.userEntities).where(inArray(schema.userEntities.userId, userIds)).all() : Promise.resolve([]),
  ]);
  for (const u of users) {
    const cv: ChannelViewer = {
      viewer: { id: u.id, level: u.level } as Viewer,
      projects: new Map(members.filter((m) => m.userId === u.id).map((m) => [row.projectId as string, m.role])),
      entities: new Set(entities.filter((e) => e.userId === u.id).map((e) => e.entityId)),
      rules: new Map(rules.has(u.id) ? [[row.id, rules.get(u.id) as "allow" | "block"]] : []),
    };
    out.set(u.id, u.status === "active" && canSeeChannel(row, cv));
  }
  return out;
}

accessRoutes.get("/v1/voice/rooms/:id/access", async (c) => {
  const viewer = requireLevel(c, "admin", "Only Admins and Superadmins see who may use a meeting room.");
  const row = await loadLounge(c, viewer, c.req.param("id"));
  return c.json<VoiceRoomAccess>(await describe(c, viewer, row));
});

accessRoutes.put("/v1/voice/rooms/:id/access", async (c) => {
  const viewer = requireLevel(c, "admin", "Only Admins and Superadmins change who may use a meeting room.");
  const row = await loadLounge(c, viewer, c.req.param("id"));
  const input = await parseBody(c, voiceRoomAccessInput);
  const db = c.var.db;

  // The audience: where the room's project and entity land.
  let projectId = row.projectId;
  let entityScope = row.entityScope;
  let projectName: string | null = null;
  if (input.audience === "everyone") [projectId, entityScope] = [null, null];
  else if (input.audience === "solutions" || input.audience === "lab") [projectId, entityScope] = [null, input.audience];
  else if (input.audience === "project") {
    const project = await db.select({ id: schema.projects.id, name: schema.projects.name, entityScope: schema.projects.entityScope }).from(schema.projects).where(eq(schema.projects.id, input.projectId ?? "")).get();
    if (!project) notFound("That project");
    projectId = project.id;
    projectName = project.name;
    entityScope = project.entityScope === "both" ? null : project.entityScope;
  }
  const inviteOnly = input.audience === "people";
  // The allow list only means something for an invite-only room.
  const allowedIds = inviteOnly ? [...new Set(input.allowedIds)] : [];
  const blockedIds = [...new Set(input.blockedIds)];

  const listed = [...allowedIds, ...blockedIds];
  const people = listed.length > 0 ? await db.select({ id: schema.users.id, name: schema.users.name, level: schema.users.permissionLevel }).from(schema.users).where(inArray(schema.users.id, listed)).all() : [];
  if (people.length !== new Set(listed).size) notFound("One of those people");
  const levelOf = new Map(people.map((p) => [p.id, p.level]));
  if (blockedIds.some((id) => levelOf.get(id) === "superadmin")) invalid("Superadmins cannot be blocked from a meeting room.");
  if (blockedIds.includes(viewer.id)) invalid("You cannot block yourself.");

  const before = await describe(c, viewer, row);
  const now = Date.now();
  const rules = new Map<string, "allow" | "block">([...allowedIds.map((id) => [id, "allow"] as const), ...blockedIds.map((id) => [id, "block"] as const)]);
  const nameOf = new Map(people.map((p) => [p.id, p.name]));
  const added = (ids: string[], had: { id: string }[]) => ids.filter((id) => !had.some((p) => p.id === id)).map((id) => nameOf.get(id) ?? id);
  const removed = (ids: string[], had: { id: string; name: string }[]) => had.filter((p) => !ids.includes(p.id)).map((p) => p.name);
  const changes = [
    audienceOf(row) !== input.audience || (input.audience === "project" && row.projectId !== projectId) ? `open to ${input.audience === "project" ? `${projectName ?? "the project"}'s members` : AUDIENCE_WORDS[input.audience]}` : null,
    added(allowedIds, before.allowed).length ? `allowed ${added(allowedIds, before.allowed).join(", ")}` : null,
    removed(allowedIds, before.allowed).length ? `no longer allowed: ${removed(allowedIds, before.allowed).join(", ")}` : null,
    added(blockedIds, before.blocked).length ? `blocked ${added(blockedIds, before.blocked).join(", ")}` : null,
    removed(blockedIds, before.blocked).length ? `unblocked ${removed(blockedIds, before.blocked).join(", ")}` : null,
  ].filter((x): x is string => x !== null);

  await db.batch([
    db.update(schema.voiceRooms).set({ projectId, entityScope, inviteOnly, updatedAt: now }).where(eq(schema.voiceRooms.id, row.id)),
    db.delete(schema.voiceRoomPeople).where(eq(schema.voiceRoomPeople.roomId, row.id)),
    ...[...rules].map(([userId, rule]) => db.insert(schema.voiceRoomPeople).values({ roomId: row.id, userId, rule, createdAt: now, createdBy: viewer.id })),
    auditInsert(db, c, {
      actorId: viewer.id,
      action: "voice.room_access_changed",
      target: { type: "voice_room", id: row.id, label: row.name ?? "Meeting room" },
      details: changes.length > 0 ? `Meeting room ${changes.join("; ")}` : "Meeting room access saved with no change",
    }),
  ]);

  // Anyone inside who may no longer use the room leaves it now.
  const next: SettingsRow = { ...row, projectId, entityScope, inviteOnly, updatedAt: now };
  const access = await requireRoom(c, viewer, row.id);
  const state = await roomStub(c.env, row.id).snapshot(access.meta);
  const inside = [...new Set(state.devices.map((d) => d.userId))].filter((id) => id !== viewer.id);
  const allowedNow = await stillAllowed(db, next, inside, rules);
  for (const userId of inside) {
    if (allowedNow.get(userId) === false) await roomStub(c.env, row.id).moderate("disconnect", userId, viewer.name);
  }
  // Who sees the room changed: their sidebars add or remove it now.
  announceVoiceChannels(c);
  return c.json<VoiceRoomAccess>(await describe(c, viewer, next));
});
