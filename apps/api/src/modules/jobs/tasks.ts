import { schema } from "@big-brain/db";
import { dhakaDayKey, formatDate, formatTime, formatTime24, logWeekNumber } from "@big-brain/shared";
import { inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { activityItems } from "../../common/activity";
import { kickDispatcher, notifyItems } from "../../common/notify";
import { peopleWithMissingWeeks } from "../logbook/service";
import { meetingsInRange } from "../meetings/service";
import { openCardsDueOn } from "../projects/dashboard";

/*
 * Scheduled jobs (docs/05-architecture, "Scheduled jobs"). Each finds the work,
 * writes notification and outbox rows in one batch, and wakes the Dispatcher.
 */

const DAY_MS = 86_400_000;
const MINUTE = 60_000;

async function commit(c: Context<AppEnv>, items: BatchItem<"sqlite">[]): Promise<void> {
  if (items.length === 0) return;
  for (let i = 0; i < items.length; i += 40) {
    await c.var.db.batch(items.slice(i, i + 40) as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  }
  kickDispatcher(c.env, c.executionCtx);
}

/** Friday 10:00 Dhaka: one email per person listing weeks not yet reminded, and one reminder row per week. */
export async function logbookReminder(c: Context<AppEnv>): Promise<Record<string, number>> {
  const db = c.var.db;
  const now = Date.now();
  const missing = await peopleWithMissingWeeks(db, undefined, now);
  if (missing.length === 0) return { people: 0, weeks: 0 };
  const sent = await db
    .select()
    .from(schema.logbookReminders)
    .where(inArray(schema.logbookReminders.userId, missing.map((m) => m.person.id)))
    .all();
  const already = new Set(sent.map((s) => `${s.userId}:${s.weekStartOn}`));
  const items: BatchItem<"sqlite">[] = [];
  let people = 0;
  let weeks = 0;
  let newest: Date | null = null;
  for (const { person, weeks: all } of missing) {
    const fresh = all.filter((w) => !already.has(`${person.id}:${w.id}`));
    if (fresh.length === 0) continue;
    people += 1;
    weeks += fresh.length;
    const latest = fresh[fresh.length - 1]!;
    if (!newest || latest.start > newest) newest = latest.start;
    const list = fresh.map((w) => `Week ${logWeekNumber(w.id)}, starting ${formatDate(w.start)}`).join("\n");
    items.push(
      ...(await notifyItems(db, c.env, {
        recipientIds: [person.id],
        kind: "logbook_missing",
        title: fresh.length === 1 ? `Your log for week ${logWeekNumber(latest.id)} is missing` : `${fresh.length} Log Book weeks are missing`,
        body: "Fill it in any time. It will be marked Late.",
        link: `/logbook/?week=${latest.id}`,
        email: {
          subject: fresh.length === 1 ? "Your Log Book week is missing" : `${fresh.length} Log Book weeks are missing`,
          text: `Hello ${person.name},\n\nThese Log Book weeks are not logged yet:\n${list}\n\nYou can still fill them in. They will be marked Late.\n${c.env.APP_URL}/logbook/?week=${latest.id}\n`,
        },
      })),
    );
    for (const w of fresh) items.push(db.insert(schema.logbookReminders).values({ userId: person.id, weekStartOn: w.id, emailedAt: now }).onConflictDoNothing());
  }
  if (people > 0 && newest) {
    items.push(
      ...(await activityItems(db, c.env, {
        event: "logbook.friday_missing",
        actorId: null,
        text: `listed ${people} ${people === 1 ? "person" : "people"} with missing Log Book entries for the week of ${formatDate(newest)}`,
        place: "Log Book",
        link: "/logbook/team/",
        at: now,
      })),
    );
  }
  await commit(c, items);
  return { people, weeks };
}

/** Every 5 minutes: push a reminder for meetings starting in the next 15 minutes, once each. */
export async function meetingReminders(c: Context<AppEnv>): Promise<Record<string, number>> {
  const db = c.var.db;
  const now = Date.now();
  const upcoming = (await meetingsInRange(db, now, now + 15 * MINUTE, "all")).filter((m) => m.status !== "cancelled" && Date.parse(m.start) > now);
  if (upcoming.length === 0) return { meetings: 0 };
  const done = await db
    .select({ id: schema.meetingRemindersSent.meetingId })
    .from(schema.meetingRemindersSent)
    .where(inArray(schema.meetingRemindersSent.meetingId, upcoming.map((m) => m.id)))
    .all();
  const skip = new Set(done.map((d) => d.id));
  const items: BatchItem<"sqlite">[] = [];
  let count = 0;
  for (const m of upcoming.filter((x) => !skip.has(x.id))) {
    count += 1;
    items.push(
      ...(await notifyItems(db, c.env, {
        recipientIds: [m.organizer.id, ...m.invitees.map((i) => i.person.id)],
        kind: "meeting_soon",
        title: `${m.title} starts at ${formatTime(m.start)}`,
        body: m.place ?? m.link ?? undefined,
        link: `/meetings/view/?id=${encodeURIComponent(m.id)}`,
        push: true,
        skipActor: false,
      })),
      db.insert(schema.meetingRemindersSent).values({ meetingId: m.id, sentAt: now }).onConflictDoNothing(),
    );
  }
  await commit(c, items);
  return { meetings: count };
}

/** Once a day at 09:00 Dhaka (first 5-minute run): cards due tomorrow and cards that became overdue today. */
export async function cardDue(c: Context<AppEnv>): Promise<Record<string, number>> {
  const now = Date.now();
  const hhmm = formatTime24(now);
  const force = c.req.query("force") === "1";
  if (!force && !(hhmm >= "09:00" && hhmm < "09:05")) return { cards: 0 };
  const db = c.var.db;
  const tomorrow = dhakaDayKey(now + DAY_MS);
  const yesterday = dhakaDayKey(now - DAY_MS);
  const cards = await openCardsDueOn(db, [tomorrow, yesterday]);
  const items: BatchItem<"sqlite">[] = [];
  // activityItems reads up to 3 rows per call and a job has 50 queries: past 8 cards, one combined event.
  const overdueCards = cards.filter((x) => x.dueOn === yesterday);
  if (overdueCards.length > 8) {
    const rest = overdueCards.length - 8;
    items.push(...(await activityItems(db, c.env, { event: "projects.card_overdue", actorId: null, text: `${rest} more cards are overdue`, place: "Projects", link: "/projects/", at: now })));
  }
  for (const card of overdueCards.slice(0, 8)) {
    items.push(
      ...(await activityItems(db, c.env, {
        event: "projects.card_overdue",
        actorId: null,
        text: `${card.title} is overdue since ${formatDate(`${card.dueOn}T06:00:00Z`)}`,
        place: card.projectName,
        link: `/projects/board/?id=${encodeURIComponent(card.projectId)}&card=${encodeURIComponent(card.reference)}`,
        at: now,
      })),
    );
  }
  for (const card of cards.filter((x) => x.assigneeIds.length > 0)) {
    const overdue = card.dueOn === yesterday;
    items.push(
      ...(await notifyItems(db, c.env, {
        recipientIds: card.assigneeIds,
        kind: "card_due",
        title: `${card.reference} ${card.title} ${overdue ? "is overdue" : "is due tomorrow"}`,
        link: `/projects/board/?id=${encodeURIComponent(card.projectId)}&card=${encodeURIComponent(card.reference)}`,
        push: true,
        skipActor: false,
      })),
    );
  }
  await commit(c, items);
  return { cards: cards.length };
}
