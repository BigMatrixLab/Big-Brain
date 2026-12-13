import type { Context } from "hono";
import { forbidden } from "../../common/errors";
import { isSuperadmin } from "../../common/permissions";
import { requireLevel, requireViewer, type Viewer } from "../../common/session";
import type { AppEnv } from "../../env";

/*
 * Who uses the Fund tracker: every Superadmin, and the people a Superadmin gives it to (user.fund_tracker_access).
 * Those people view, add, edit, move, archive and restore calls and their files. Approving a call opens a fund in
 * Finance, so it stays with Superadmins, as does choosing who has access.
 */

export const TRACKER_ONLY = "You do not have access to the Fund tracker. Ask a Superadmin to give it to you.";
export const APPROVE_ONLY = "Only Superadmins can approve a call, because approving opens a fund in Finance.";

/** Superadmins, and anyone a Superadmin gave the Fund tracker to. */
export function canUseTracker(who: Pick<Viewer, "level" | "fundTrackerAccess">): boolean {
  return isSuperadmin(who) || who.fundTrackerAccess;
}

/** The signed-in person, when they may use the Fund tracker; 403 otherwise. */
export function requireTracker(c: Context<AppEnv>): Viewer {
  const viewer = requireViewer(c);
  if (!canUseTracker(viewer)) forbidden(TRACKER_ONLY);
  return viewer;
}

/** Approving a call: Superadmins only. */
export function requireApprover(c: Context<AppEnv>): Viewer {
  return requireLevel(c, "superadmin", APPROVE_ONLY);
}

/** Whether someone with this level and flag may open the Fund tracker: for notification links. */
export function opensTracker(level: Viewer["level"], fundTrackerAccess: boolean): boolean {
  return level === "superadmin" || fundTrackerAccess;
}
