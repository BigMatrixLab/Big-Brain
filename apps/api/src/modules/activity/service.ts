import { schema, type Db } from "@big-brain/db";
import {
  ACTIVITY_EVENT_KEYS,
  DAILY_EMAIL_LIMIT,
  DEFAULT_ACTIVITY_EMAIL_MODE,
  INSTANT_EMAIL_CUTOFF,
  dhakaDayKey,
  isActivityEvent,
  type ActivityEmailMode,
} from "@big-brain/shared";
import type { ActivityEmailSettings, EmailBudget, UpdateActivityEmailBody } from "@big-brain/types";
import { and, count, eq, gte, inArray } from "drizzle-orm";
import { invalid } from "../../common/errors";

const DHAKA_OFFSET_MS = 6 * 3_600_000;

/** UTC instant of the last midnight in Dhaka. */
export function dhakaMidnight(now: number): number {
  return Date.parse(`${dhakaDayKey(now)}T00:00:00Z`) - DHAKA_OFFSET_MS;
}

/** Email outbox rows created since midnight Dhaka (one query). */
export async function emailsSentToday(db: Db, now: number): Promise<number> {
  const row = await db
    .select({ n: count() })
    .from(schema.outbox)
    .where(and(eq(schema.outbox.channel, "email"), gte(schema.outbox.createdAt, dhakaMidnight(now))))
    .get();
  return row?.n ?? 0;
}

export function budgetOf(sentToday: number): EmailBudget {
  return { sentToday, limit: DAILY_EMAIL_LIMIT, cutoff: INSTANT_EMAIL_CUTOFF, instantPaused: sentToday >= INSTANT_EMAIL_CUTOFF };
}

export async function getSettings(db: Db, userId: string, now = Date.now()): Promise<ActivityEmailSettings> {
  const [prefs, sent] = await Promise.all([
    db.select().from(schema.activityEmailPrefs).where(eq(schema.activityEmailPrefs.userId, userId)).all(),
    emailsSentToday(db, now),
  ]);
  const modes = new Map(prefs.map((p) => [p.event, p.mode as ActivityEmailMode]));
  return {
    events: ACTIVITY_EVENT_KEYS.map((event) => ({ event, mode: modes.get(event) ?? DEFAULT_ACTIVITY_EMAIL_MODE })),
    budget: budgetOf(sent),
  };
}

/** Stores only modes that differ from Instant; setting back to Instant deletes the row. One batch. */
export async function updateSettings(db: Db, userId: string, body: UpdateActivityEmailBody, now = Date.now()): Promise<ActivityEmailSettings> {
  body.changes.forEach((change, i) => {
    if (!isActivityEvent(change.event)) invalid("That event is not one Big Brain sends emails about.", { [`changes.${i}.event`]: "That event is not one Big Brain sends emails about." });
  });
  const last = new Map(body.changes.map((c) => [c.event, c.mode]));
  const toInstant = [...last].filter(([, mode]) => mode === DEFAULT_ACTIVITY_EMAIL_MODE).map(([event]) => event);
  const toStore = [...last].filter(([, mode]) => mode !== DEFAULT_ACTIVITY_EMAIL_MODE);
  const statements = [
    ...(toInstant.length
      ? [db.delete(schema.activityEmailPrefs).where(and(eq(schema.activityEmailPrefs.userId, userId), inArray(schema.activityEmailPrefs.event, toInstant)))]
      : []),
    ...toStore.map(([event, mode]) =>
      db
        .insert(schema.activityEmailPrefs)
        .values({ userId, event, mode, updatedAt: now })
        .onConflictDoUpdate({ target: [schema.activityEmailPrefs.userId, schema.activityEmailPrefs.event], set: { mode, updatedAt: now } }),
    ),
  ];
  if (statements.length) await db.batch(statements as [(typeof statements)[number], ...typeof statements]);
  return getSettings(db, userId, now);
}
