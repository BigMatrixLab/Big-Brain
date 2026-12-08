import { schema } from "@big-brain/db";
import type { NotificationChannel, NotificationPrefCell, NotificationPrefEvent, NotificationPrefRow } from "@big-brain/types";
import { notificationPrefsBody, pushSubscriptionBody } from "@big-brain/validation";
import { and, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { Hono } from "hono";
import type { AppEnv } from "../../env";
import { NOTIFICATION_DEFAULTS } from "../../common/notify";
import { requireViewer, type Viewer } from "../../common/session";
import { newId } from "../../lib/ids";
import { bad, parseFieldBody } from "./service";

// Notification preferences and Web Push subscriptions (docs/07-api, "Notifications" and the people client).

export const routes = new Hono<AppEnv>();

const CHANNELS: NotificationChannel[] = ["inApp", "email", "push"];

interface PrefMeta {
  event: NotificationPrefEvent;
  label: string;
  description: string;
  notes?: Partial<Record<NotificationChannel, string>>;
}

/** Same rows, labels and notes as the api-client mock (people.ts, defaultPrefs). */
const ROWS: PrefMeta[] = [
  { event: "messages", label: "Messages and mentions", description: "Direct messages, @mentions, @everyone and thread replies" },
  { event: "meeting_changes", label: "Meeting invites and changes", description: "Invites, changes and cancellations" },
  { event: "meeting_soon", label: "Meeting starting soon", description: "15 minutes before a meeting you are invited to, and when it starts" },
  { event: "cards", label: "Cards", description: "Assigned to you, due soon or overdue" },
  { event: "logbook_missing", label: "Log Book missing", description: "Friday 10 AM reminder when a week is not logged", notes: { inApp: "Shown at sign-in" } },
  { event: "expense_submitted", label: "Expense requests to review", description: "When someone submits a request" },
  { event: "expense_decided", label: "Your expense requests", description: "Approved, rejected or paid" },
  { event: "fund_deadlines", label: "Funding call deadlines", description: "7 days and 1 day before a call you own or work on closes" },
  { event: "leave", label: "Leave", description: "Requests to decide, decisions on your leave and cancellations" },
  { event: "document_issued", label: "Documents issued to you", description: "Letters and certificates from the Document Hub" },
  { event: "document_expiry", label: "Documents expiring", description: "30 days and 7 days before an organisation file or document expires" },
  { event: "password_reset_requested", label: "Password reset requests", description: "When someone asks a Superadmin for a reset" },
  { event: "new_device_sign_in", label: "Sign-in from a new device", description: "An email each time your account is used on a new device", notes: { email: "Kept on for security" } },
];

/** Some events only reach Superadmins, and the CEO has no Log Book. */
function appliesTo(event: NotificationPrefEvent, viewer: Pick<Viewer, "level" | "logbookExempt">): boolean {
  if (event === "expense_submitted" || event === "password_reset_requested" || event === "document_expiry") return viewer.level === "superadmin";
  if (event === "logbook_missing") return !viewer.logbookExempt;
  return true;
}

type Stored = Map<string, boolean>;

const keyOf = (event: string, channel: string) => `${event}:${channel}`;

function buildRows(viewer: Viewer, stored: Stored): NotificationPrefRow[] {
  return ROWS.filter((row) => appliesTo(row.event, viewer)).map((row) => {
    const cell = (channel: NotificationChannel): NotificationPrefCell => {
      const def = NOTIFICATION_DEFAULTS[row.event][channel];
      const note = row.notes?.[channel];
      if (def === "always" || def === "unavailable") return note ? { state: def, note } : { state: def };
      return { state: (stored.get(keyOf(row.event, channel)) ?? def === "on") ? "on" : "off" };
    };
    return { event: row.event, label: row.label, description: row.description, inApp: cell("inApp"), email: cell("email"), push: cell("push") };
  });
}

async function loadStored(c: Parameters<typeof requireViewer>[0], userId: string): Promise<Stored> {
  const rows = await c.var.db.select().from(schema.notificationPreferences).where(eq(schema.notificationPreferences.userId, userId)).all();
  return new Map(rows.map((r) => [keyOf(r.event, r.channel), r.enabled]));
}

routes.get("/v1/me/notification-preferences", async (c) => {
  const viewer = requireViewer(c);
  return c.json(buildRows(viewer, await loadStored(c, viewer.id)));
});

routes.patch("/v1/me/notification-preferences", async (c) => {
  const viewer = requireViewer(c);
  const db = c.var.db;
  const { changes } = await parseFieldBody(c, notificationPrefsBody);
  const stored = await loadStored(c, viewer.id);
  const rows = buildRows(viewer, stored);
  const now = Date.now();
  const items: BatchItem<"sqlite">[] = [];
  for (const change of changes) {
    const row = rows.find((r) => r.event === change.event) ?? bad("event", "That notification setting does not exist.");
    if (!CHANNELS.includes(change.channel)) bad("channel", "That notification setting does not exist.");
    const state = row[change.channel].state;
    if (state !== "on" && state !== "off") bad("channel", `${row.label} cannot be changed for this channel.`);
    const key = keyOf(change.event, change.channel);
    stored.set(key, change.enabled);
    // Only choices that differ from the default are stored.
    const isDefault = change.enabled === (NOTIFICATION_DEFAULTS[row.event][change.channel] === "on");
    if (isDefault) {
      const t = schema.notificationPreferences;
      items.push(db.delete(t).where(and(eq(t.userId, viewer.id), eq(t.event, change.event), eq(t.channel, change.channel))));
    } else {
      items.push(
        db
          .insert(schema.notificationPreferences)
          .values({ userId: viewer.id, event: change.event, channel: change.channel, enabled: change.enabled, updatedAt: now })
          .onConflictDoUpdate({
            target: [schema.notificationPreferences.userId, schema.notificationPreferences.event, schema.notificationPreferences.channel],
            set: { enabled: change.enabled, updatedAt: now },
          }),
      );
    }
  }
  const [first, ...rest] = items;
  if (first) await db.batch([first, ...rest]);
  return c.json(buildRows(viewer, stored));
});

routes.post("/v1/me/push-subscriptions", async (c) => {
  // Also for Admins and Superadmins who have not set up 2FA yet: a new account turns notifications on first.
  const viewer = requireViewer(c, { allowMissingTwoFactor: true });
  const input = await parseFieldBody(c, pushSubscriptionBody);
  if (!input.endpoint) bad("endpoint", "The browser did not return a push address. Try again.");
  const p256dh = input.keys?.p256dh;
  const auth = input.keys?.auth;
  if (!p256dh || !auth) bad("keys", "The browser did not return push keys. Try again.");
  const now = Date.now();
  const values = { userId: viewer.id, p256dh, auth, userAgent: c.req.header("user-agent") ?? null, deletedAt: null };
  await c.var.db
    .insert(schema.pushSubscriptions)
    .values({ id: newId("psh", now), endpoint: input.endpoint, createdAt: now, ...values })
    .onConflictDoUpdate({ target: schema.pushSubscriptions.endpoint, set: values });
  return c.json({ ok: true });
});
