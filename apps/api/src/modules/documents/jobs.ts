import { schema } from "@big-brain/db";
import { daysBetween, expiryReminderFor } from "@big-brain/api-client/modules/documents-hub";
import { dhakaDayKey, formatDayKey, formatTime24 } from "@big-brain/shared";
import { and, eq, gte, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { kickDispatcher, notifyItems } from "../../common/notify";
import type { AppEnv } from "../../env";
import { registerJob } from "../jobs/routes";
import { storageUsage } from "./storage";

/*
 * Expiry reminders (job "document-expiry", every 5 minutes from apps/worker). Between 09:00 and 10:00
 * Dhaka it tells every Superadmin, once each, 30 days and 7 days before an organisation file, a person's
 * file or an issued letter expires. document_expiry_reminders records what was sent, so reruns and
 * missed runs never double up. At most 10 items per run keeps a run within the query limit.
 */

const DAY_MS = 86_400_000;
const PER_RUN = 10;

type Due = { kind: "issued" | "upload" | "library"; id: string; title: string; expiresOn: string };

function when(daysLeft: number): string {
  return daysLeft === 0 ? "expires today" : daysLeft === 1 ? "expires tomorrow" : `expires in ${daysLeft} days`;
}

export async function documentExpiry(c: Context<AppEnv>): Promise<Record<string, number>> {
  const now = Date.now();
  const force = c.req.query("force") === "1";
  const hhmm = formatTime24(now);
  if (!force && !(hhmm >= "09:00" && hhmm < "10:00")) return { documents: 0 };
  const db = c.var.db;
  const today = dhakaDayKey(now);
  const until = dhakaDayKey(now + 30 * DAY_MS);
  const [library, uploads, issued] = await Promise.all([
    db
      .select({ id: schema.libraryItems.id, title: schema.libraryItems.title, expiresOn: schema.libraryItems.expiresOn })
      .from(schema.libraryItems)
      .where(and(isNull(schema.libraryItems.deletedAt), isNull(schema.libraryItems.archivedAt), isNotNull(schema.libraryItems.expiresOn), gte(schema.libraryItems.expiresOn, today), lte(schema.libraryItems.expiresOn, until)))
      .all(),
    db
      .select({ id: schema.personFiles.id, title: schema.personFiles.title, expiresOn: schema.personFiles.expiresOn })
      .from(schema.personFiles)
      .where(
        and(
          isNull(schema.personFiles.deletedAt),
          isNull(schema.personFiles.archivedAt),
          isNotNull(schema.personFiles.expiresOn),
          gte(schema.personFiles.expiresOn, today),
          lte(schema.personFiles.expiresOn, until),
        ),
      )
      .all(),
    db
      .select({ id: schema.documents.id, title: schema.documents.referenceNo, expiresOn: schema.documents.expiresOn })
      .from(schema.documents)
      .where(and(isNull(schema.documents.deletedAt), eq(schema.documents.status, "issued"), isNotNull(schema.documents.expiresOn), gte(schema.documents.expiresOn, today), lte(schema.documents.expiresOn, until)))
      .all(),
  ]);
  const candidates: Due[] = [
    ...library.map((r) => ({ kind: "library" as const, id: r.id, title: r.title, expiresOn: r.expiresOn! })),
    ...uploads.map((r) => ({ kind: "upload" as const, id: r.id, title: r.title, expiresOn: r.expiresOn! })),
    ...issued.map((r) => ({ kind: "issued" as const, id: r.id, title: r.title ?? "A document", expiresOn: r.expiresOn! })),
  ];
  const storage = await storageWarning(c, today, now);
  if (candidates.length === 0) return { documents: 0, storage };
  const sent = await db.select().from(schema.documentExpiryReminders).where(inArray(schema.documentExpiryReminders.itemId, candidates.map((d) => d.id))).all();
  const done = new Set(sent.map((s) => `${s.itemKind}:${s.itemId}:${s.daysBefore}:${s.expiresOn}`));
  const due = candidates
    .map((d) => ({ ...d, daysLeft: daysBetween(today, d.expiresOn) }))
    .map((d) => ({ ...d, reminder: expiryReminderFor(d.daysLeft) }))
    .filter((d): d is typeof d & { reminder: 7 | 30 } => d.reminder !== null && !done.has(`${d.kind}:${d.id}:${d.reminder}:${d.expiresOn}`))
    .slice(0, PER_RUN);
  if (due.length === 0) return { documents: 0, storage };

  const superadmins = (
    await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(and(eq(schema.users.status, "active"), eq(schema.users.permissionLevel, "superadmin")))
      .all()
  ).map((r) => r.id);

  const items: BatchItem<"sqlite">[] = [];
  for (const d of due) {
    const title = `${d.title} ${when(d.daysLeft)}`;
    const link = `/documents/?open=${d.kind}:${encodeURIComponent(d.id)}`;
    const body = `Expires ${formatDayKey(d.expiresOn)}`;
    if (superadmins.length) {
      items.push(
        ...(await notifyItems(db, c.env, {
          recipientIds: superadmins,
          kind: "document_expiring",
          title,
          body,
          link,
          email: { subject: `Document ${when(d.daysLeft)}: ${d.title}`, text: `${title}.\n\n${body}\n\nOpen it: ${c.env.APP_URL ?? ""}${link}\n` },
          push: true,
          skipActor: false,
        })),
      );
    }
    items.push(db.insert(schema.documentExpiryReminders).values({ itemKind: d.kind, itemId: d.id, daysBefore: d.reminder, expiresOn: d.expiresOn, sentAt: now }).onConflictDoNothing());
  }
  for (let i = 0; i < items.length; i += 40) await db.batch(items.slice(i, i + 40) as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  kickDispatcher(c.env, c.executionCtx);
  return { documents: due.length, storage };
}

/**
 * Past 8 GB of the free 10 GB, every Superadmin is told once a month (recorded in
 * document_expiry_reminders as item "storage"/"warn" with the month as the date).
 */
async function storageWarning(c: Context<AppEnv>, today: string, now: number): Promise<number> {
  const db = c.var.db;
  const usage = await storageUsage(db);
  if (usage.usedBytes < usage.warnBytes) return 0;
  const month = today.slice(0, 7);
  const sent = await db
    .select()
    .from(schema.documentExpiryReminders)
    .where(and(eq(schema.documentExpiryReminders.itemKind, "storage"), eq(schema.documentExpiryReminders.itemId, "warn"), eq(schema.documentExpiryReminders.expiresOn, month)))
    .get();
  if (sent) return 0;
  const superadmins = (await db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.status, "active"), eq(schema.users.permissionLevel, "superadmin"))).all()).map((r) => r.id);
  const gb = (usage.usedBytes / 1024 ** 3).toFixed(1);
  const title = `Storage is at ${gb} GB of 10 GB`;
  const link = "/documents/?storage=1";
  const items: BatchItem<"sqlite">[] = superadmins.length
    ? await notifyItems(db, c.env, {
        recipientIds: superadmins,
        kind: "storage_warning",
        title,
        body: "Export or archive files before the free storage runs out.",
        link,
        email: { subject: title, text: `${title}.\n\nExport the files or remove what is no longer needed.\n\nOpen it: ${c.env.APP_URL ?? ""}${link}\n` },
        push: true,
        skipActor: false,
      })
    : [];
  items.push(db.insert(schema.documentExpiryReminders).values({ itemKind: "storage", itemId: "warn", daysBefore: 0, expiresOn: month, sentAt: now }).onConflictDoNothing());
  await db.batch(items as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
  kickDispatcher(c.env, c.executionCtx);
  return 1;
}

registerJob("document-expiry", documentExpiry);
