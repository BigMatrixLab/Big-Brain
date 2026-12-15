import type { Person, VoiceChannelCreate, VoiceRoomState } from "@big-brain/types";
import { ApiError } from "../errors";
import { people, personRef, projectSeeds } from "../mock/fixtures";
import { hasLevel, notFound, viewer } from "../mock/transport";
import { CHANNEL_SEEDS } from "./chat";
import { mockGuestIdentity, mockMeetingRoom } from "./guest-meetings-mock";
import { PROJECT_EXTRAS } from "./projects-seed";
import { VOICE_CHANNEL_SEEDS, type VoiceChannelSeed } from "./voice-channels-seed";
import { voiceChannelCategory } from "@big-brain/shared";
import { registerVoiceCategoryLookup } from "./chat-categories-mock";

/*
 * The mock's voice access rules, the same as apps/api/src/modules/voice/access.ts:
 *  - voice channels: a project's for its members, Admins and Superadmins; one without
 *    a project for its entity's people (or everyone when the scope is null).
 *  - DMs: their members only.
 *  - text channels: a huddle, for whoever can read and post there (private channels: members only).
 */

export const CHANNEL_ROOMS_MOVED = "Calls happen in meeting rooms now. Pick one under Meetings in Chat.";

export interface MockAccess {
  name: string;
  kind: VoiceRoomState["kind"];
  conversationId: string | null;
  projectId: string | null;
  canUse: boolean;
  canManage: boolean;
  canModerate: boolean;
  canInvite: boolean;
  defaultOn: boolean;
  /** A text channel's old room. */
  moved: boolean;
}

/** People a project's lead invited into a channel meeting: room id to user ids. */
export const invitedToMeeting = new Map<string, Set<string>>();

let channels: VoiceChannelSeed[] = VOICE_CHANNEL_SEEDS.map((c) => ({ ...c }));

/** Tests: back to the demo voice channels. */
export function resetMockChannels(): void {
  invitedToMeeting.clear();
  channels = VOICE_CHANNEL_SEEDS.map((c) => ({ ...c }));
}

export function findChannel(id: string): VoiceChannelSeed | undefined {
  return channels.find((c) => c.id === id);
}

function projectMembers(projectId: string): string[] {
  const base = projectSeeds.find((p) => p.id === projectId);
  return base ? [...base.memberIds, ...(PROJECT_EXTRAS[projectId]?.extraMemberIds ?? [])] : [];
}

registerVoiceCategoryLookup((id) => {
  const c = findChannel(id);
  return c ? voiceChannelCategory(c) : undefined;
});

export function canSeeChannel(c: VoiceChannelSeed, who: Person = viewer()): boolean {
  if ((c.blocked ?? []).includes(who.id) && who.level !== "superadmin") return false;
  if (hasLevel("admin", who)) return true;
  if (c.inviteOnly) return (c.allowed ?? []).includes(who.id);
  if (c.projectId) return projectMembers(c.projectId).includes(who.id);
  if (c.entityScope) return who.entityIds.includes(c.entityScope);
  return true;
}

/** Voice channels the viewer sees: project ones first (by project name), then position, then name. */
export function visibleChannels(who: Person = viewer()): VoiceChannelSeed[] {
  const projectName = (c: VoiceChannelSeed) => projectSeeds.find((p) => p.id === c.projectId)?.name ?? "";
  return channels
    .filter((c) => canSeeChannel(c, who))
    .sort((a, b) => (a.projectId ? 0 : 1) - (b.projectId ? 0 : 1) || projectName(a).localeCompare(projectName(b)) || a.position - b.position || a.name.localeCompare(b.name));
}

export function projectNameOf(c: VoiceChannelSeed): string | null {
  return c.projectId ? (projectSeeds.find((p) => p.id === c.projectId)?.name ?? null) : null;
}

export function addChannel(input: VoiceChannelCreate): VoiceChannelSeed {
  if (!hasLevel("admin")) throw new ApiError("forbidden", "Only Admins and Superadmins create voice channels.", 403);
  const projectId = input.projectId ?? null;
  const project = projectId ? projectSeeds.find((p) => p.id === projectId) : undefined;
  if (projectId && !project) notFound("That project");
  const siblings = channels.filter((c) => c.projectId === projectId);
  const channel: VoiceChannelSeed = {
    id: `lng_${Math.random().toString(36).slice(2, 10)}`,
    name: input.name.trim(),
    projectId,
    entityScope: project ? project.entityId : (input.entityScope ?? null),
    position: siblings.length === 0 ? 0 : Math.max(...siblings.map((c) => c.position)) + 1,
  };
  channels.push(channel);
  return channel;
}

export function removeChannel(id: string): void {
  if (!hasLevel("admin")) throw new ApiError("forbidden", "Only Admins and Superadmins remove voice channels.", 403);
  const i = channels.findIndex((c) => c.id === id);
  if (i < 0) notFound("That voice channel");
  channels.splice(i, 1);
}

export function access(roomId: string, who: Person = viewer()): MockAccess {
  if (roomId.startsWith("gmt_")) {
    const meeting = mockMeetingRoom(roomId);
    if (!meeting) notFound("That meeting");
    // A guest (a token, no account) cannot moderate; the host and Superadmins can.
    const staff = !mockGuestIdentity() && (meeting.hostId === who.id || who.level === "superadmin");
    return { name: meeting.title, kind: "guest", conversationId: null, projectId: null, canUse: true, canManage: staff, canModerate: staff, canInvite: false, defaultOn: true, moved: false };
  }
  const channel = findChannel(roomId);
  if (channel) {
    if (!canSeeChannel(channel, who)) {
      const why = (channel.blocked ?? []).includes(who.id)
        ? "You cannot join this meeting room."
        : channel.inviteOnly
          ? "This meeting room is only for the people an Admin chose."
          : channel.projectId
            ? "This voice channel is for the project's members."
            : "This voice channel is for people in another entity.";
      throw new ApiError("forbidden", why, 403);
    }
    const lead = projectSeeds.find((p) => p.id === channel.projectId)?.leadId === who.id;
    const admin = hasLevel("admin", who);
    return { name: channel.name, kind: "lounge", conversationId: null, projectId: channel.projectId, canUse: who.status === "active", canManage: admin, canModerate: admin || lead, canInvite: false, defaultOn: true, moved: false };
  }
  if (roomId.startsWith("lng_")) notFound("That voice channel");
  const ch = CHANNEL_SEEDS.find((c) => c.id === roomId);
  if (!ch) notFound("That voice room");
  const project = projectSeeds.find((p) => p.id === ch.projectId);
  const members: string[] = ch.memberIds ?? (project ? [...project.memberIds] : people.filter((p) => p.status === "active").map((p) => p.id));
  const invited = (invitedToMeeting.get(roomId) ?? new Set<string>()).has(who.id);
  const readable = ch.kind === "dm" || ch.kind === "private" ? members.includes(who.id) : ch.kind === "project" ? members.includes(who.id) || hasLevel("admin", who) || invited : true;
  if (!readable) throw new ApiError("forbidden", "You are not a member of this conversation.", 403);
  const isDm = ch.kind === "dm";
  const name = isDm ? members.filter((id) => id !== who.id).map((id) => personRef(id).name).join(", ") : ch.name;
  return {
    name,
    kind: isDm ? "dm" : "channel",
    conversationId: ch.id,
    projectId: ch.projectId,
    canUse: !ch.archived && (ch.postLevel === "member" || hasLevel("admin", who)),
    canManage: false,
    // As the server: a Superadmin in a DM call moderates it (no move).
    canModerate: isDm && !ch.archived && who.level === "superadmin",
    canInvite: ch.kind === "project" && !ch.archived && (hasLevel("admin", who) || project?.leadId === who.id),
    defaultOn: true,
    moved: false,
  };
}

/** The voice channel a project has (the first by position), or null. No permission check. */
export function mockChannelOfProject(projectId: string): string | null {
  return [...channels].filter((c) => c.projectId === projectId).sort((a, b) => a.position - b.position)[0]?.id ?? null;
}
