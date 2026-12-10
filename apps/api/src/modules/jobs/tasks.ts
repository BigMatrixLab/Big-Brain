import { schema } from "@big-brain/db";
import { dhakaDayKey, formatDate, formatTime, formatTime24, logWeekNumber } from "@big-brain/shared";
import { and, asc, eq, inArray, isNull, lte } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { kickDispatcher, notifyItems } from "../../common/notify";
import { peopleWithMissingWeeks } from "../logbook/service";
import { alertKey, alertTitle, dueStage, joinLink } from "../meetings/alerts";
import { meetingsInRange } from "../meetings/service";
import { roomIdOfLink } from "../voice/meetings";
import { openCardsDueOn } from "../projects/dashboard";
import { canRead, findMember, postRestrictionFor, type ConversationRow } from "../chat/access";
import { postMessage } from "../chat/post";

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
  for (const { person, weeks: all } of missing) {
    const fresh = all.filter((w) => !already.has(`${person.id}:${w.id}`));
    if (fresh.length === 0) continue;
    people += 1;
    weeks += fresh.length;
    const latest = fresh[fresh.length - 1]!;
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
  await commit(c, items);
  return { people, weeks };
}

/** Every 5 minutes: push a reminder for meetings starting in the next 15 minutes, once each. */
export async function meetingReminders(c: Context<AppEnv>): Promise<Record<string, number>> {
  const db = c.var.db;
  const now = Date.now();
  const starting = await meetingStarts(c, now);
  // Meetings in a Big Brain room get the 10 and 5 minute join alerts instead (meetingAlerts).
  const upcoming = (await meetingsInRange(db, now, now + 15 * MINUTE, "all")).filter((m) => m.status !== "cancelled" && Date.parse(m.start) > now && !roomIdOfLink(m.link));
  if (upcoming.length === 0) return { meetings: 0, started: starting };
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
  return { meetings: count, started: starting };
}

/**
 * When a meeting starts (this 5-minute run or the one before): "Standup is starting now", to the organiser and
 * invitees. A meeting held in a voice channel links straight to the channel. Same preference as "starting soon".
 * Sent once: the reminder table holds "start:<id>" for it.
 */
async function meetingStarts(c: Context<AppEnv>, now: number): Promise<number> {
  const db = c.var.db;
  const started = (await meetingsInRange(db, now - 5 * MINUTE, now + MINUTE, "all")).filter((m) => m.status !== "cancelled" && Date.parse(m.start) > now - 5 * MINUTE && Date.parse(m.start) <= now);
  if (started.length === 0) return 0;
  const key = (id: string) => `start:${id}`;
  const done = await db
    .select({ id: schema.meetingRemindersSent.meetingId })
    .from(schema.meetingRemindersSent)
    .where(inArray(schema.meetingRemindersSent.meetingId, started.map((m) => key(m.id))))
    .all();
  const skip = new Set(done.map((d) => d.id));
  const todo = started.filter((m) => !skip.has(key(m.id)));
  const roomIds = [...new Set(todo.flatMap((m) => roomIdOfLink(m.link) ?? []))];
  const rooms = roomIds.length ? await db.select({ id: schema.voiceRooms.id, name: schema.voiceRooms.name }).from(schema.voiceRooms).where(inArray(schema.voiceRooms.id, roomIds)).all() : [];
  const roomName = new Map(rooms.map((r) => [r.id, r.name ?? "the voice channel"]));
  const items: BatchItem<"sqlite">[] = [];
  for (const m of todo) {
    const roomId = roomIdOfLink(m.link);
    const inRoom = roomId && roomName.has(roomId);
    items.push(
      ...(await notifyItems(db, c.env, {
        recipientIds: [m.organizer.id, ...m.invitees.map((i) => i.person.id)],
        kind: "meeting_started",
        title: `${m.title} is starting now`,
        body: inRoom ? `Join ${roomName.get(roomId as string)}` : (m.place ?? m.link ?? undefined),
        link: inRoom ? joinLink(roomId as string) : `/meetings/view/?id=${encodeURIComponent(m.id)}`,
        push: true,
        skipActor: false,
        inAppAlways: Boolean(inRoom),
      })),
      db.insert(schema.meetingRemindersSent).values({ meetingId: key(m.id), sentAt: now }).onConflictDoNothing(),
    );
  }
  await commit(c, items);
  return todo.length;
}

/**
 * Every minute: for meetings held in a Big Brain room, the "starts in 10 minutes" and "starts in 5 minutes" alerts.
 * Opening one joins the room at once, muted, camera off. Each stage is sent once per meeting.
 */
export async function meetingAlerts(c: Context<AppEnv>): Promise<Record<string, number>> {
  const db = c.var.db;
  const now = Date.now();
  const due = (await meetingsInRange(db, now, now + 10 * MINUTE, "all"))
    .filter((m) => m.status !== "cancelled" && roomIdOfLink(m.link))
    .flatMap((m) => {
      const stage = dueStage(Date.parse(m.start), now);
      return stage ? [{ m, stage, key: alertKey(stage, m.id) }] : [];
    });
  if (due.length === 0) return { alerts: 0 };
  const sent = await db
    .select({ id: schema.meetingRemindersSent.meetingId })
    .from(schema.meetingRemindersSent)
    .where(inArray(schema.meetingRemindersSent.meetingId, due.map((d) => d.key)))
    .all();
  const skip = new Set(sent.map((s) => s.id));
  const items: BatchItem<"sqlite">[] = [];
  let count = 0;
  for (const { m, stage, key } of due.filter((d) => !skip.has(d.key))) {
    count += 1;
    items.push(
      ...(await notifyItems(db, c.env, {
        recipientIds: [m.organizer.id, ...m.invitees.map((i) => i.person.id)],
        kind: "meeting_soon",
        title: alertTitle(stage, m.title),
        body: "Tap to join. You will join muted with your camera off.",
        link: joinLink(roomIdOfLink(m.link) as string),
        push: true,
        skipActor: false,
        // People who never turned push on still see the alert in the bell.
        inAppAlways: true,
      })),
      db.insert(schema.meetingRemindersSent).values({ meetingId: key, sentAt: now }).onConflictDoNothing(),
    );
  }
  await commit(c, items);
  return { alerts: count };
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

/**
 * Every 5 minutes: sends the "Remind me" reminders that are due, at most 50 a run (the rest go next run). Each
 * becomes one in-app notification and a push that opens the message, and is marked sent in the same batch.
 */
export async function chatReminders(c: Context<AppEnv>): Promise<Record<string, number>> {
  const db = c.var.db;
  const now = Date.now();
  const due = await db
    .select()
    .from(schema.chatReminders)
    .where(and(isNull(schema.chatReminders.sentAt), isNull(schema.chatReminders.canceledAt), lte(schema.chatReminders.remindAt, now)))
    .orderBy(asc(schema.chatReminders.remindAt))
    .limit(50)
    .all();
  const items: BatchItem<"sqlite">[] = [];
  for (const rem of due) {
    const what = rem.note || rem.excerpt || "a message";
    items.push(
      ...(await notifyItems(db, c.env, {
        recipientIds: [rem.userId],
        kind: "chat_reminder",
        title: `Reminder: ${what.length > 100 ? `${what.slice(0, 99)}…` : what}`,
        ...(rem.note && rem.excerpt ? { body: rem.excerpt } : {}),
        link: rem.conversationId && rem.messageId ? `/chat/?c=${encodeURIComponent(rem.conversationId)}&m=${encodeURIComponent(rem.messageId)}` : "/chat/",
        push: true,
        skipActor: false,
      })),
      db.update(schema.chatReminders).set({ sentAt: now }).where(eq(schema.chatReminders.id, rem.id)),
    );
  }
  await commit(c, items);
  return { reminders: due.length };
}


const SCHEDULED_PER_RUN = 6;

/**
 * Every 5 minutes: posts the scheduled messages that are due, at most 6 a run (the rest go next run). Each goes
 * through the normal posting path as its author, after checking again that they are active, can still read the
 * conversation and may post in it. When they cannot, the message is marked failed and the author is told why.
 */
export async function scheduledMessages(c: Context<AppEnv>): Promise<Record<string, number>> {
  const db = c.var.db;
  const t = schema.scheduledMessages;
  const now = Date.now();
  const due = await db.select().from(t).where(and(isNull(t.sentAt), isNull(t.canceledAt), isNull(t.failedAt), lte(t.sendAt, now))).orderBy(asc(t.sendAt)).limit(SCHEDULED_PER_RUN).all();
  if (due.length === 0) return { sent: 0, failed: 0 };
  const userIds = [...new Set(due.map((d) => d.userId))];
  const convIds = [...new Set(due.map((d) => d.conversationId))];
  const users = await db.select({ id: schema.users.id, name: schema.users.name, level: schema.users.permissionLevel, status: schema.users.status }).from(schema.users).where(inArray(schema.users.id, userIds)).all();
  const convs = await db.select().from(schema.conversations).where(and(inArray(schema.conversations.id, convIds), isNull(schema.conversations.deletedAt))).all();
  const userById = new Map(users.map((u) => [u.id, u]));
  const convById = new Map<string, ConversationRow>(convs.map((x) => [x.id, x]));
  let sent = 0;
  const failures: BatchItem<"sqlite">[] = [];
  for (const row of due) {
    const user = userById.get(row.userId);
    const conv = convById.get(row.conversationId);
    let failure: string | null = null;
    if (!user || user.status !== "active") failure = "Your account is not active.";
    else if (!conv) failure = "That conversation no longer exists.";
    else if (!canRead(conv, await findMember(db, conv.id, user.id), { level: user.level })) failure = "You are no longer in that conversation.";
    else failure = postRestrictionFor(conv, { level: user.level });
    if (failure || !user || !conv) {
      const reason = failure ?? "It could not be sent.";
      failures.push(
        db.update(t).set({ failedAt: now, failure: reason }).where(eq(t.id, row.id)),
        ...(await notifyItems(db, c.env, {
          recipientIds: [row.userId],
          kind: "chat_reminder",
          title: "Your scheduled message was not sent",
          body: reason,
          link: conv ? `/chat/?c=${encodeURIComponent(conv.id)}` : "/chat/",
          push: true,
          skipActor: false,
        })),
      );
      continue;
    }
    try {
      await postMessage(c, conv, { id: user.id, name: user.name }, { text: row.text, clientId: row.id });
      await db.update(t).set({ sentAt: Date.now() }).where(eq(t.id, row.id));
      sent += 1;
    } catch {
      // Left unsent, so the next run tries again. A message that keeps failing stops after an hour.
      if (now - row.sendAt > 60 * MINUTE) failures.push(db.update(t).set({ failedAt: now, failure: "It could not be sent." }).where(eq(t.id, row.id)));
    }
  }
  await commit(c, failures);
  return { sent, failed: failures.length };
}
