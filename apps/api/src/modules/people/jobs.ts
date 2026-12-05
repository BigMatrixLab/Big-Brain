import { schema } from "@big-brain/db";
import { dhakaDayKey, formatDayKey, formatTime24 } from "@big-brain/shared";
import { and, eq, isNotNull, ne } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { activityItems } from "../../common/activity";
import { auditInsert } from "../../common/audit";
import { kickDispatcher } from "../../common/notify";
import { endAllSessions } from "../../common/session";
import type { AppEnv } from "../../env";
import { leaveChannelsItem } from "../chat/service";
import { registerJob } from "../jobs/routes";
import { activeSuperadminCount, personLink } from "./service";

/*
 * Offboarding deactivations (job "scheduled-deactivations", every 5 minutes from apps/worker).
 * From 18:00 Dhaka on a person's last working day (or any later run, if one was missed) it deactivates
 * the account, signs them out and takes them out of channels. The last active Superadmin is never
 * deactivated: that one is skipped and left scheduled. At most 5 people per run (each adds an activity event that reads up to 3 rows) keeps a run within the
 * 50-query limit; the rest go in the next run.
 */

const PER_RUN = 5;

export async function scheduledDeactivations(c: Context<AppEnv>): Promise<Record<string, number>> {
  const now = Date.now();
  const force = c.req.query("force") === "1";
  const db = c.var.db;
  const today = dhakaDayKey(now);
  const due = await db
    .select()
    .from(schema.users)
    .where(and(isNotNull(schema.users.deactivateOn), ne(schema.users.status, "deactivated")))
    .all();
  const ready = due
    .filter((u) => force || (u.deactivateOn as string) < today || ((u.deactivateOn as string) === today && formatTime24(now) >= "18:00"))
    .sort((a, b) => (a.deactivateOn as string).localeCompare(b.deactivateOn as string))
    .slice(0, PER_RUN);
  if (ready.length === 0) return { deactivated: 0, skipped: 0 };
  let superadmins = await activeSuperadminCount(db);
  const items: BatchItem<"sqlite">[] = [];
  let skipped = 0;
  for (const user of ready) {
    if (user.permissionLevel === "superadmin" && user.status === "active") {
      if (superadmins <= 1) {
        skipped += 1;
        continue;
      }
      superadmins -= 1;
    }
    items.push(
      db.update(schema.users).set({ status: "deactivated", deactivatedAt: now, deactivatedBy: user.deactivateScheduledBy, deactivateOn: null, deactivateScheduledBy: null, updatedAt: now }).where(eq(schema.users.id, user.id)),
      endAllSessions(db, user.id),
      leaveChannelsItem(db, user.id, now),
      auditInsert(db, c, {
        actorId: user.deactivateScheduledBy ?? user.id,
        action: "person.deactivated",
        target: { type: "person", id: user.id, label: user.name },
        details: `Deactivated on schedule (last working day ${formatDayKey(user.deactivateOn as string)})`,
        metadata: { scheduled: true },
      }),
      ...(await activityItems(db, c.env, { event: "people.offboarding_finished", actorId: null, text: `finished offboarding for ${user.name}, deactivated on schedule`, place: "People", link: personLink(user.id), at: now })),
    );
  }
  for (let i = 0; i < items.length; i += 40) {
    const [first, ...rest] = items.slice(i, i + 40);
    if (first) await db.batch([first, ...rest]);
  }
  if (items.length > 0) kickDispatcher(c.env, c.executionCtx);
  return { deactivated: ready.length - skipped, skipped };
}

registerJob("scheduled-deactivations", scheduledDeactivations);
