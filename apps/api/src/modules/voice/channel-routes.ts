import { schema } from "@big-brain/db";
import type { VoiceChannel, VoiceChannelMeeting, VoiceEntityScope, VoiceRoomSummary } from "@big-brain/types";
import { voiceChannelInput, voiceLoungeInput, type VoiceChannelInput } from "@big-brain/validation";
import { and, eq, isNull, max } from "drizzle-orm";
import { Hono, type Context } from "hono";
import type { AppEnv } from "../../env";
import { auditInsert } from "../../common/audit";
import { notFound } from "../../common/errors";
import { requireLevel, requireViewer, type Viewer } from "../../common/session";
import { parseBody } from "../../common/validate";
import { newId } from "../../lib/ids";
import { voiceCategoryOf } from "../chat/categories";
import { LOUNGE_PREFIX, announceVoiceChannels, canSeeChannel, describeVoiceChannel, loadChannelViewer, requireRoom, roomStub, type RoomAccess, type SettingsRow } from "./access";
import { channelMeetings } from "./meetings";
import { summaries, toSummary } from "./service";

/*
 * Voice channels (docs/07-api, "Voice"): standalone rooms Admins make, for one
 * project or for an entity's people. Stored as voice_rooms rows of kind "lounge";
 * /v1/voice/lounges stays as the older name for the same thing.
 */
export const channelRoutes = new Hono<AppEnv>();

/** Enough for every project plus the company rooms; one directory read covers them all. */
const MAX_CHANNELS = 200;

interface Listed {
  row: SettingsRow;
  projectName: string | null;
  access: RoomAccess;
}

/** The voice channels the viewer can see, in list order. Three queries. */
export async function visibleChannels(c: Context<AppEnv>, viewer: Viewer): Promise<Listed[]> {
  const db = c.var.db;
  const rows = await db
    .select({ row: schema.voiceRooms, projectName: schema.projects.name })
    .from(schema.voiceRooms)
    .leftJoin(schema.projects, eq(schema.projects.id, schema.voiceRooms.projectId))
    .where(and(eq(schema.voiceRooms.kind, "lounge"), isNull(schema.voiceRooms.deletedAt)))
    .limit(MAX_CHANNELS)
    .all();
  const cv = await loadChannelViewer(db, viewer, { entities: true });
  return rows
    .filter((r) => canSeeChannel(r.row, cv))
    .map((r) => ({ row: r.row, projectName: r.row.projectId ? (r.projectName ?? null) : null, access: describeVoiceChannel(r.row, cv) }))
    .sort(listOrder);
}

/** Project channels first (by project name), then position, then name. */
function listOrder(a: Listed, b: Listed): number {
  const aProject = a.row.projectId ? 0 : 1;
  const bProject = b.row.projectId ? 0 : 1;
  if (aProject !== bProject) return aProject - bProject;
  const byProject = (a.projectName ?? "").localeCompare(b.projectName ?? "");
  if (byProject !== 0) return byProject;
  if (a.row.position !== b.row.position) return a.row.position - b.row.position;
  return (a.row.name ?? "").localeCompare(b.row.name ?? "");
}

function toChannel(row: SettingsRow, projectName: string | null, summary: VoiceRoomSummary, meeting: VoiceChannelMeeting | null = null): VoiceChannel {
  return {
    id: row.id,
    name: row.name ?? "Voice channel",
    projectId: row.projectId,
    projectName,
    entityScope: row.entityScope,
    position: row.position,
    categoryId: voiceCategoryOf(row),
    meeting,
    enabled: row.enabled,
    mode: row.mode,
    inviteOnly: row.inviteOnly,
    summary,
  };
}

/** Creates a voice channel, audited. A project's channel takes the project's entity. */
async function createChannel(c: Context<AppEnv>, viewer: Viewer, input: VoiceChannelInput): Promise<{ row: SettingsRow; projectName: string | null }> {
  const db = c.var.db;
  let entityScope: VoiceEntityScope | null = input.entityScope ?? null;
  let projectName: string | null = null;
  const projectId = input.projectId ?? null;
  if (projectId) {
    const project = await db.select({ name: schema.projects.name, entityScope: schema.projects.entityScope }).from(schema.projects).where(eq(schema.projects.id, projectId)).get();
    if (!project) notFound("That project");
    projectName = project.name;
    entityScope = project.entityScope === "both" ? null : project.entityScope;
  }
  const last = await db
    .select({ position: max(schema.voiceRooms.position) })
    .from(schema.voiceRooms)
    .where(and(eq(schema.voiceRooms.kind, "lounge"), isNull(schema.voiceRooms.deletedAt), projectId ? eq(schema.voiceRooms.projectId, projectId) : isNull(schema.voiceRooms.projectId)))
    .get();
  const now = Date.now();
  const id = newId(LOUNGE_PREFIX.slice(0, -1), now);
  const row: SettingsRow = {
    id,
    kind: "lounge",
    conversationId: null,
    name: input.name,
    projectId,
    entityScope,
    position: last?.position === null || last?.position === undefined ? 0 : last.position + 1,
    categoryId: null,
    enabled: true,
    mode: "voice",
    inviteOnly: false,
    createdAt: now,
    updatedAt: now,
    createdBy: viewer.id,
    deletedAt: null,
    deletedBy: null,
  };
  const scope = projectName ? ` for ${projectName}` : entityScope ? ` for ${entityScope === "lab" ? "Lab" : "Company"} people` : "";
  await db.batch([
    db.insert(schema.voiceRooms).values(row),
    auditInsert(db, c, { actorId: viewer.id, action: "voice.room_created", target: { type: "voice_room", id, label: input.name }, details: `Voice channel "${input.name}" created${scope}` }),
  ]);
  announceVoiceChannels(c);
  return { row, projectName };
}

/** Soft-deletes a voice channel and sends everyone in it out, audited. */
async function deleteChannel(c: Context<AppEnv>, viewer: Viewer, roomId: string): Promise<void> {
  const access = await requireRoom(c, viewer, roomId);
  if (access.meta.kind !== "lounge") notFound("That voice channel");
  const db = c.var.db;
  const now = Date.now();
  await db.batch([
    db.update(schema.voiceRooms).set({ deletedAt: now, deletedBy: viewer.id, updatedAt: now }).where(eq(schema.voiceRooms.id, access.meta.roomId)),
    auditInsert(db, c, { actorId: viewer.id, action: "voice.room_deleted", target: { type: "voice_room", id: access.meta.roomId, label: access.meta.name }, details: "Voice channel removed" }),
  ]);
  await roomStub(c.env, access.meta.roomId).shutDown();
  announceVoiceChannels(c);
}

channelRoutes.get("/v1/voice/channels", async (c) => {
  const viewer = requireViewer(c);
  const listed = await visibleChannels(c, viewer);
  const [sums, meetings] = await Promise.all([summaries(c, listed.map((l) => l.access)), channelMeetings(c.var.db, viewer, listed.map((l) => l.row.id))]);
  return c.json<{ items: VoiceChannel[] }>({ items: listed.map((l, i) => toChannel(l.row, l.projectName, sums[i] as VoiceRoomSummary, meetings.get(l.row.id) ?? null)) });
});

channelRoutes.post("/v1/voice/channels", async (c) => {
  const viewer = requireLevel(c, "admin", "Only Admins and Superadmins create voice channels.");
  const input = await parseBody(c, voiceChannelInput);
  const { row, projectName } = await createChannel(c, viewer, input);
  const access = describeVoiceChannel(row, { viewer, projects: new Map(), entities: new Set(), rules: new Map() });
  return c.json<VoiceChannel>(toChannel(row, projectName, toSummary(access, null)), 201);
});

channelRoutes.delete("/v1/voice/channels/:id", async (c) => {
  const viewer = requireLevel(c, "admin", "Only Admins and Superadmins remove voice channels.");
  await deleteChannel(c, viewer, c.req.param("id"));
  return c.body(null, 204);
});

// ---------- Older names: lounges are voice channels now ----------

channelRoutes.get("/v1/voice/lounges", async (c) => {
  const viewer = requireViewer(c);
  const listed = await visibleChannels(c, viewer);
  return c.json<{ items: VoiceRoomSummary[] }>({ items: await summaries(c, listed.map((l) => l.access)) });
});

channelRoutes.post("/v1/voice/lounges", async (c) => {
  const viewer = requireLevel(c, "admin", "Only Admins and Superadmins create voice channels.");
  const { name } = await parseBody(c, voiceLoungeInput);
  const { row } = await createChannel(c, viewer, { name });
  return c.json<VoiceRoomSummary>(toSummary(describeVoiceChannel(row, { viewer, projects: new Map(), entities: new Set(), rules: new Map() }), null), 201);
});

channelRoutes.delete("/v1/voice/lounges/:id", async (c) => {
  const viewer = requireLevel(c, "admin", "Only Admins and Superadmins remove voice channels.");
  await deleteChannel(c, viewer, c.req.param("id"));
  return c.body(null, 204);
});
