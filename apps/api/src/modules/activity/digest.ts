import { schema, type Db } from "@big-brain/db";
import { ACTIVITY_EVENTS, ACTIVITY_GROUPS, DAILY_DIGEST_HOUR_DHAKA, DEFAULT_ACTIVITY_EMAIL_MODE, formatTime24, type ActivityEmailMode } from "@big-brain/shared";
import { and, count, gt, inArray, lte } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { outboxEmail } from "../../common/notify";
import { absoluteLink, dhakaClock, dhakaStamp, FOOTER, sentence } from "./email";

// Hourly and daily digests (feature-plan.md, Notifications): one email per Superadmin and period,
// grouped as in ACTIVITY_GROUPS, skipped when empty.

const HOUR_MS = 3_600_000;
export const EVENT_CAP = 2000;

type EventRow = typeof schema.activityEvents.$inferSelect;
export type DigestKind = "hourly" | "daily";

export interface DigestResult {
  hourly: number;
  daily: number;
  emails: number;
}

/** Whether this clock reading is in the daily digest hour in Dhaka. */
export function isDailyHour(now: number): boolean {
  return Number(formatTime24(now).slice(0, 2)) === DAILY_DIGEST_HOUR_DHAKA;
}

export function buildDigest(kind: DigestKind, events: EventRow[], names: Map<string, string>, appUrl: string, from: number, now: number, more: number): { subject: string; text: string } {
  const lines: string[] = [kind === "hourly" ? `Activity from ${dhakaStamp(from)} to ${dhakaClock(now)}.` : `Activity since ${dhakaStamp(from)}.`];
  for (const group of ACTIVITY_GROUPS) {
    const inGroup = events.filter((e) => (ACTIVITY_EVENTS[e.event as keyof typeof ACTIVITY_EVENTS]?.group ?? "system") === group.id);
    if (inGroup.length === 0) continue;
    lines.push("", group.label);
    for (const e of inGroup) {
      const link = absoluteLink(appUrl, e.link);
      lines.push(`${dhakaClock(e.createdAt)}  ${sentence(e, e.actorId ? (names.get(e.actorId) ?? null) : null)}${link ? `  ${link}` : ""}`);
    }
  }
  if (more > 0) lines.push("", `and ${more} more`);
  lines.push("", FOOTER);
  const total = events.length + more;
  const subject = `Big Brain: ${total} ${total === 1 ? "update" : "updates"}, ${kind === "hourly" ? "hourly" : "daily"} digest`;
  return { subject, text: `${lines.join("\n")}\n` };
}

/**
 * Runs the digests due at `now`: always the hourly one, plus the daily one in the 18:00 Dhaka hour.
 * 5 reads (Superadmins and names, prefs, state, events, plus a count only past the cap), then one
 * batch per Superadmin holding the outbox rows and the new covered_until values.
 */
export async function runDigests(db: Db, appUrl: string, now: number): Promise<DigestResult> {
  const result: DigestResult = { hourly: 0, daily: 0, emails: 0 };
  const people = await db.select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, level: schema.users.permissionLevel, status: schema.users.status }).from(schema.users).all();
  const names = new Map(people.map((p) => [p.id, p.name]));
  const admins = people.filter((p) => p.level === "superadmin" && p.status === "active");
  if (admins.length === 0) return result;
  const ids = admins.map((a) => a.id);
  const [prefs, states] = await Promise.all([
    db.select().from(schema.activityEmailPrefs).where(inArray(schema.activityEmailPrefs.userId, ids)).all(),
    db.select().from(schema.activityDigestState).where(inArray(schema.activityDigestState.userId, ids)).all(),
  ]);
  const mode = (userId: string, event: string): ActivityEmailMode =>
    (prefs.find((p) => p.userId === userId && p.event === event)?.mode as ActivityEmailMode | undefined) ?? DEFAULT_ACTIVITY_EMAIL_MODE;
  const covered = (userId: string, kind: DigestKind) => states.find((s) => s.userId === userId && s.kind === kind)?.coveredUntil;
  const daily = isDailyHour(now);
  const from = (userId: string, kind: DigestKind) => covered(userId, kind) ?? now - (kind === "hourly" ? HOUR_MS : 24 * HOUR_MS);

  const earliest = Math.min(...admins.flatMap((a) => [from(a.id, "hourly"), ...(daily ? [from(a.id, "daily")] : [])]));
  const loaded = await db.select().from(schema.activityEvents).where(and(gt(schema.activityEvents.createdAt, earliest), lte(schema.activityEvents.createdAt, now))).orderBy(schema.activityEvents.createdAt).limit(EVENT_CAP + 1).all();
  const events = loaded.slice(0, EVENT_CAP);
  let beyond = 0;
  if (loaded.length > EVENT_CAP) {
    const total = await db.select({ n: count() }).from(schema.activityEvents).where(and(gt(schema.activityEvents.createdAt, earliest), lte(schema.activityEvents.createdAt, now))).get();
    beyond = Math.max(0, (total?.n ?? 0) - EVENT_CAP);
  }

  for (const admin of admins) {
    const items: BatchItem<"sqlite">[] = [];
    const kinds: DigestKind[] = daily ? ["hourly", "daily"] : ["hourly"];
    for (const kind of kinds) {
      const start = from(admin.id, kind);
      const mine = events.filter(
        (e) =>
          e.createdAt > start &&
          e.actorId !== admin.id &&
          (kind === "hourly" ? mode(admin.id, e.event) === "hourly" || (mode(admin.id, e.event) === "instant" && e.budgetDeferred) : mode(admin.id, e.event) === "daily"),
      );
      if (mine.length > 0) {
        const mail = buildDigest(kind, mine, names, appUrl, start, now, beyond);
        items.push(outboxEmail(db, admin.email, mail.subject, mail.text, now));
        result[kind] += 1;
        result.emails += 1;
      }
      items.push(
        db
          .insert(schema.activityDigestState)
          .values({ userId: admin.id, kind, coveredUntil: now })
          .onConflictDoUpdate({ target: [schema.activityDigestState.userId, schema.activityDigestState.kind], set: { coveredUntil: now } }),
      );
    }
    await db.batch(items as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  }
  return result;
}

