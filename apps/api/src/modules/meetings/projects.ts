import type { Db } from "@big-brain/db";
import type { EntityId } from "@big-brain/types";
import { HttpError } from "../../common/errors";
import type { Viewer } from "../../common/session";
import { cardRefs, projectAccess, projectMemberIds, visibleProjectIds } from "../projects/service";

/** What meetings need to know about a project, for the signed-in person. */
export interface ProjectCtx {
  id: string;
  name: string;
  entityId: EntityId;
  archived: boolean;
  isMember: boolean;
  /** Lead, Overseer, Admin or Superadmin. */
  canManage: boolean;
}

/**
 * Looks projects up through the projects module's services, once per project and request.
 * A project the viewer is not in (and is no Admin of) resolves to null.
 */
export class ProjectResolver {
  private cache = new Map<string, Promise<ProjectCtx | null>>();
  constructor(
    private db: Db,
    private viewer: Viewer,
  ) {}

  get(projectId: string): Promise<ProjectCtx | null> {
    let hit = this.cache.get(projectId);
    if (!hit) {
      hit = projectAccess(this.db, this.viewer, projectId)
        .then((a): ProjectCtx => ({
          id: a.projectId,
          name: a.name,
          // "both" projects have no single entity; the UI groups them with Company.
          entityId: a.entityScope === "lab" ? "lab" : "solutions",
          archived: a.archived,
          isMember: a.isMember,
          canManage: a.canManage,
        }))
        .catch((err: unknown) => {
          if (err instanceof HttpError && (err.code === "forbidden" || err.code === "not_found")) return null;
          throw err;
        });
      this.cache.set(projectId, hit);
    }
    return hit;
  }

  /** Throws the module's own not_found or forbidden when the viewer has no access. */
  access(projectId: string) {
    return projectAccess(this.db, this.viewer, projectId);
  }
}

export const memberIdsOf = (db: Db, projectId: string): Promise<string[]> => projectMemberIds(db, projectId);
export const visibleProjects = (db: Db, viewer: Viewer): Promise<string[]> => visibleProjectIds(db, viewer);
export const cardRefsOf = (db: Db, ids: readonly string[]) => (ids.length === 0 ? Promise.resolve(new Map()) : cardRefs(db, ids));
