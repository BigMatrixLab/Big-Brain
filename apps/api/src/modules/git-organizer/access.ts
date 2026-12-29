import { canUseGitOrganizer } from "@big-brain/shared";
import type { Context } from "hono";
import { forbidden } from "../../common/errors";
import { requireLevel, requireViewer, type Viewer } from "../../common/session";
import type { AppEnv } from "../../env";

/*
 * Who uses the Git Organizer: Admins and Superadmins, and the people a Superadmin gives it to
 * (user.git_organizer_access). A Superadmin can take it from anyone else, Admins and Superadmins included.
 * Everyone with access sees and organizes everything in it.
 */

const ACCESS_ONLY = "You do not have access to the Git Organizer. Ask a Superadmin to give it to you.";
const MANAGE_ONLY = "Only Superadmins can choose who uses the Git Organizer.";

/** The signed-in person, when they may use the Git Organizer; 403 otherwise. */
export function requireOrganizer(c: Context<AppEnv>): Viewer {
  const viewer = requireViewer(c);
  if (!canUseGitOrganizer(viewer.level, viewer.gitOrganizerAccess)) forbidden(ACCESS_ONLY);
  return viewer;
}

/** Choosing who has access: Superadmins who still have it themselves. */
export function requireAccessManager(c: Context<AppEnv>): Viewer {
  requireLevel(c, "superadmin", MANAGE_ONLY);
  return requireOrganizer(c);
}
