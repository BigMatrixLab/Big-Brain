import { schema } from "@big-brain/db";
import { dhakaDayKey, formatDayKey, formatTaka, formatTime24 } from "@big-brain/shared";
import { and, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { activityItems } from "../../common/activity";
import { kickDispatcher, notifyItems } from "../../common/notify";
import type { AppEnv } from "../../env";
import { registerJob } from "../jobs/routes";

/*
 * Deadline reminders for funding calls (job "fund-deadlines", every 5 minutes from apps/worker).
 * Between 09:00 and 10:00 Dhaka it sends, once each, a reminder 7 days and 1 day before a call
 * in Found or Applying closes: to its owner and team, or to every Superadmin when it has none.
 * fund_opportunity_reminders records what was sent, so reruns and missed runs never double up.
 * At most 5 calls per run (up to two notify groups of two queries each, plus 3 for the activity) keeps a run within the
 * 50-query limit; the rest go in the next run.
 */

const DAY_MS = 86_400_000;
const PER_RUN = 5;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Which reminder is due for a call closing in `daysLeft` days: 1 (today or tomorrow), 7 (within a week), or none. */
export function reminderFor(daysLeft: number): 1 | 7 | null {
  if (daysLeft < 0) return null;
  if (daysLeft <= 1) return 1;
  if (daysLeft <= 7) return 7;
  return null;
}

function when(daysLeft: number): string {
  return daysLeft === 0 ? "closes today" : daysLeft === 1 ? "closes tomorrow" : `closes in ${daysLeft} days`;
}

export async function fundDeadlines(c: Context<AppEnv>): Promise<Record<string, number>> {
  const now = Date.now();
  const force = c.req.query("force") === "1";
  const hhmm = formatTime24(now);
  if (!force && !(hhmm >= "09:00" && hhmm < "10:00")) return { calls: 0 };
  const db = c.var.db;
  const today = dhakaDayKey(now);
  const weekOut = dhakaDayKey(now + 7 * DAY_MS);
  const opp = schema.fundOpportunities;
  const open = await db
    .select()
    .from(opp)
    .where(and(isNull(opp.deletedAt), inArray(opp.stage, ["found", "applying"]), gte(opp.closesOn, today), lte(opp.closesOn, weekOut)))
    .all();
  if (open.length === 0) return { calls: 0 };
  const sent = await db.select().from(schema.fundOpportunityReminders).where(inArray(schema.fundOpportunityReminders.opportunityId, open.map((o) => o.id))).all();
  const done = new Set(sent.map((s) => `${s.opportunityId}:${s.daysBefore}:${s.closesOn}`));
  const due = open
    .map((o) => ({ o, daysLeft: daysBetween(today, o.closesOn ?? today) }))
    .map((x) => ({ ...x, kind: reminderFor(x.daysLeft) }))
    .filter((x): x is typeof x & { kind: 1 | 7 } => x.kind !== null && !done.has(`${x.o.id}:${x.kind}:${x.o.closesOn}`))
    .slice(0, PER_RUN);
  if (due.length === 0) return { calls: 0 };

  // Everyone on these calls' teams, and every Superadmin, in one query: active people only.
  const teamOf = (o: (typeof due)[number]["o"]) => [...new Set([o.ownerId ?? "", ...(o.assigneeIds ?? [])].filter(Boolean))];
  const people = await db
    .select({ id: schema.users.id, level: schema.users.permissionLevel })
    .from(schema.users)
    .where(and(eq(schema.users.status, "active"), or(eq(schema.users.permissionLevel, "superadmin"), inArray(schema.users.id, due.flatMap(({ o }) => teamOf(o))))))
    .all();
  const levelOf = new Map(people.map((p) => [p.id, p.level]));
  const superadmins = people.filter((p) => p.level === "superadmin").map((p) => p.id);

  const items: BatchItem<"sqlite">[] = [];
  for (const { o, daysLeft, kind } of due) {
    const team = teamOf(o).filter((id) => levelOf.has(id));
    const recipients = team.length ? team : superadmins;
    const title = `${o.title} ${when(daysLeft)}`;
    const link = `/fund-tracker/?card=${encodeURIComponent(o.id)}`;
    const body = `${o.funder} · ${formatTaka(o.amountPoisha)} · closes ${formatDayKey(o.closesOn ?? today)}`;
    const text = `${title}.\n\n${body}\nStage: ${o.stage === "found" ? "Found" : "Applying"}\n`;
    // Only Superadmins can open the Fund tracker; everyone else gets the reminder without the link.
    const groups = [
      { ids: recipients.filter((id) => levelOf.get(id) === "superadmin"), link, text: `${text}\nOpen it: ${c.env.APP_URL ?? ""}${link}\n` },
      { ids: recipients.filter((id) => levelOf.get(id) !== "superadmin"), link: null, text },
    ];
    for (const g of groups) {
      if (!g.ids.length) continue;
      items.push(
        ...(await notifyItems(db, c.env, {
          recipientIds: g.ids,
          kind: "fund_deadline",
          title,
          body,
          link: g.link,
          email: { subject: `Funding call ${when(daysLeft)}: ${o.title}`, text: g.text },
          push: true,
          skipActor: false,
        })),
      );
    }
    if (kind === 7) items.push(...(await activityItems(db, c.env, { event: "fund_tracker.deadline_soon", actorId: null, text: `${o.title} ${when(daysLeft)}`, place: "Fund tracker", link })));
    items.push(db.insert(schema.fundOpportunityReminders).values({ opportunityId: o.id, daysBefore: kind, closesOn: o.closesOn ?? today, sentAt: now }).onConflictDoNothing());
  }
  for (let i = 0; i < items.length; i += 40) await db.batch(items.slice(i, i + 40) as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  kickDispatcher(c.env, c.executionCtx);
  return { calls: due.length };
}

registerJob("fund-deadlines", fundDeadlines);
