import type { ChannelDetail, MeetingPlanningOptions } from "@big-brain/types";

/** More members than this and nobody is preselected: inviting a whole company by accident is worse than picking. */
export const PREFILL_MAX_MEMBERS = 30;

export interface MeetingPrefill {
  /** The viewer may call a meeting for this channel (the meeting rules: project Lead or Overseer, Admin, Superadmin). */
  allowed: boolean;
  projectId?: string;
  inviteeIds: string[];
  notice?: string;
}

/**
 * What "Schedule a meeting" fills in from a channel: its project, and its members except the viewer
 * (the organiser) and anyone deactivated (not in the planning options' people). Not for DMs.
 */
export function meetingPrefill(
  channel: Pick<ChannelDetail, "kind" | "name" | "projectId" | "members" | "memberCount" | "archived">,
  viewerId: string,
  planning: Pick<MeetingPlanningOptions, "canCreate" | "canCreateWithoutProject" | "projects" | "people">,
): MeetingPrefill {
  if (channel.kind === "dm" || channel.archived || !planning.canCreate) return { allowed: false, inviteeIds: [] };
  const project = channel.projectId ? planning.projects.find((p) => p.id === channel.projectId) : undefined;
  const allowed = channel.projectId ? Boolean(project?.canCreate) : planning.canCreateWithoutProject;
  if (!allowed) return { allowed: false, inviteeIds: [] };
  if (channel.memberCount > PREFILL_MAX_MEMBERS) {
    return {
      allowed,
      projectId: project?.id,
      inviteeIds: [],
      notice: `#${channel.name} has ${channel.memberCount} members, so nobody is added for you. Choose who to invite.`,
    };
  }
  const active = new Set(planning.people.map((p) => p.id));
  const inviteeIds = channel.members
    .map((m) => m.id)
    .filter((id) => id !== viewerId && active.has(id) && (!project || project.memberIds.includes(id)));
  return { allowed, projectId: project?.id, inviteeIds: [...new Set(inviteeIds)] };
}
