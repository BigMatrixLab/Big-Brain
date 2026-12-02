import { schema, type Db } from "@big-brain/db";
import type { ProfileTab } from "@big-brain/types";
import { isNull, ne, or } from "drizzle-orm";
import { notFound } from "../../common/errors";
import { isAdmin, isSuperadmin } from "../../common/permissions";
import type { Viewer } from "../../common/session";
import { leadsProjectOf, peopleLedBy } from "../projects/service";
import { REVOKED_MARK, findPerson, type AccountRow } from "./service";

/*
 * Who may open whose profile (docs/01-product/connected-plan.md, decision 1): Superadmins, Admins,
 * the person themselves, and the Leads of any project the person is a member of. Everyone else gets
 * not_found, so a profile's existence is not revealed. Each tab then has its own audience.
 */

/** True when the viewer may open this person's profile (0 queries for Admins and the person, else 2). */
export async function canOpenProfile(db: Db, viewer: Pick<Viewer, "id" | "level">, targetId: string): Promise<boolean> {
  if (isAdmin(viewer) || viewer.id === targetId) return true;
  return leadsProjectOf(db, viewer.id, targetId);
}

/** Ids of the people whose profile the viewer may open (1 to 2 queries). */
export async function openableIds(db: Db, viewer: Pick<Viewer, "id" | "level">): Promise<string[]> {
  if (isAdmin(viewer)) {
    const rows = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(or(isNull(schema.users.deactivatedBy), ne(schema.users.deactivatedBy, REVOKED_MARK)))
      .all();
    return rows.map((r) => r.id);
  }
  return [...new Set([viewer.id, ...(await peopleLedBy(db, viewer.id))])];
}

/** Tabs after Overview the viewer gets on this person's profile, in display order. */
export function tabsFor(viewer: Pick<Viewer, "id" | "level">, targetId: string): ProfileTab[] {
  const self = viewer.id === targetId;
  const tabs: ProfileTab[] = ["work"];
  if (isAdmin(viewer) || self) tabs.push("meetings", "logbook");
  if (isSuperadmin(viewer) || self) tabs.push("leave", "money", "documents");
  if (isAdmin(viewer)) tabs.push("account");
  // Last: everyone who may open the profile; each source in it keeps its own audience.
  tabs.push("activity");
  return tabs;
}

/** The person, or not_found when the viewer may not open their profile. */
export async function requireProfileAccess(db: Db, origin: string, viewer: Viewer, targetId: string): Promise<AccountRow> {
  if (!(await canOpenProfile(db, viewer, targetId))) notFound("That person");
  return findPerson(db, origin, targetId);
}
