import type { Db } from "@big-brain/db";
import type { ProjectOrigin } from "@big-brain/types";
import { isSuperadmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { fundIdsByProject } from "../finance/service";
import { approvedCallsForProjects } from "../fund-tracker/service";
import { channelsForProject } from "../voice/service";

export interface ProjectExtras {
  voiceChannelId: string | null;
  origin: ProjectOrigin | null;
}

/**
 * The hub fields of project summaries, for several projects at once: the voice channel (1 query) and,
 * for Superadmins only, the approved funding call that opened the project's fund (2 queries).
 * Other modules are asked through their exported services.
 */
export async function projectExtras(db: Db, viewer: Pick<Viewer, "level">, projectIds: readonly string[]): Promise<Map<string, ProjectExtras>> {
  const out = new Map<string, ProjectExtras>(projectIds.map((id) => [id, { voiceChannelId: null, origin: null }]));
  if (projectIds.length === 0) return out;
  const showOrigin = isSuperadmin(viewer);
  const [channels, fundsOf] = await Promise.all([channelsForProject(db, projectIds), showOrigin ? fundIdsByProject(db, projectIds) : Promise.resolve(new Map<string, string[]>())]);
  const calls = showOrigin ? await approvedCallsForProjects(db, { projectIds, fundIds: [...fundsOf.values()].flat() }) : [];
  for (const [id, extra] of out) {
    extra.voiceChannelId = channels.get(id) ?? null;
    const own = new Set(fundsOf.get(id) ?? []);
    const call = calls.find((c) => c.projectId === id || (c.fundId !== null && own.has(c.fundId)));
    if (call) extra.origin = { fundCallId: call.id, title: call.title };
  }
  return out;
}
