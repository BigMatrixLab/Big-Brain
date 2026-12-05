import { schema, type Db } from "@big-brain/db";
import { leaveDaysLabel } from "@big-brain/shared";
import type { NotificationKind } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Context } from "hono";
import { activityItems } from "../../common/activity";
import { invalid } from "../../common/errors";
import { kickDispatcher, notifyItems } from "../../common/notify";
import type { AppEnv } from "../../env";
import { newId } from "../../lib/ids";
import { leaveSpan, type RequestRow, type TypeRow } from "./service";

// Shared pieces of the write routes: reference checks, history rows, notifications and the batch.

export const ONLY = "Only Superadmins can do this.";

/** Active Superadmins: the people who decide leave (1 query). */
export async function superadminIds(db: Db): Promise<string[]> {
  const rows = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(and(eq(schema.users.status, "active"), eq(schema.users.permissionLevel, "superadmin")))
    .all();
  return rows.map((r) => r.id);
}

/** An active person, or invalid_input naming the field. */
export async function activePerson(db: Db, id: string, field: string, message = "Pick the person from the people list.") {
  const row = await db.select().from(schema.users).where(and(eq(schema.users.id, id), eq(schema.users.status, "active"))).get();
  return row ?? invalid(message, { [field]: "not_found" });
}

/** The cover person and the attachment, checked: the file must be the uploader's own confirmed leave upload. */
export async function checkRefs(db: Db, uploaderId: string, subjectId: string, input: { attachmentFileId?: string | null; coverUserId?: string | null }): Promise<void> {
  if (input.coverUserId) {
    if (input.coverUserId === subjectId) invalid("Pick someone else to cover.", { coverUserId: "self" });
    await activePerson(db, input.coverUserId, "coverUserId", "Pick the cover person from the people list.");
  }
  if (input.attachmentFileId) {
    const file = await db.select().from(schema.files).where(eq(schema.files.id, input.attachmentFileId)).get();
    if (!file || file.ownerModule !== "leave" || file.uploadedBy !== uploaderId || !file.confirmedAt) {
      invalid("The attachment did not upload. Attach the file again.", { attachmentFileId: "not_found" });
    }
  }
}

export type HistoryAction = "requested" | "recorded" | "approved" | "declined" | "withdrawn" | "restored" | "cancelled";

export function history(db: Db, requestId: string, action: HistoryAction, oldValue: unknown, newValue: unknown, by: string, now: number) {
  return db.insert(schema.leaveRequestHistory).values({ id: newId("lvh", now), requestId, action, oldValue, newValue, changedBy: by, changedAt: now });
}

/** Runs statements as one D1 batch (one transaction). */
export async function run(db: Db, items: BatchItem<"sqlite">[]): Promise<void> {
  const [first, ...rest] = items;
  if (first) await db.batch([first, ...rest]);
}

export interface LeaveNotice {
  recipientIds: readonly string[];
  kind: Extract<NotificationKind, "leave_requested" | "leave_decided" | "leave_cancelled">;
  title: string;
  body?: string;
  request: Pick<RequestRow, "id">;
  /** Superadmins open the request in the Requests tab; everyone else on My leave. */
  forApprovers: boolean;
  actorId: string;
}

/** Notification, email and push rows for a leave event, filtered by each person's settings (2 queries). */
export async function noticeItems(db: Db, c: Context<AppEnv>, n: LeaveNotice): Promise<BatchItem<"sqlite">[]> {
  const link = n.forApprovers ? `/leave/?tab=requests&request=${encodeURIComponent(n.request.id)}` : `/leave/?request=${encodeURIComponent(n.request.id)}`;
  return notifyItems(db, c.env, {
    recipientIds: n.recipientIds,
    kind: n.kind,
    title: n.title,
    body: n.body,
    link,
    actorId: n.actorId,
    email: { subject: n.title, text: `${n.title}.\n${n.body ? `\n${n.body}\n` : ""}\nOpen it: ${c.env.APP_URL ?? ""}${link}\n` },
    push: true,
  });
}

export const wake = (c: Context<AppEnv>): void => kickDispatcher(c.env, c.executionCtx);

/** "2 days of casual leave, Mon 23 Nov to Tue 24 Nov". */
export function describeLeave(type: Pick<TypeRow, "name">, row: Pick<RequestRow, "halfDays" | "startOn" | "endOn" | "part">): string {
  const half = row.part === "am" ? " (morning)" : row.part === "pm" ? " (afternoon)" : "";
  return `${leaveDaysLabel(row.halfDays)} of ${type.name.toLowerCase()} leave, ${leaveSpan(row.startOn, row.endOn)}${half}`;
}

/** Superadmin activity email row for a leave event (up to 3 queries); the caller adds it to its batch. */
export function leaveActivity(db: Db, c: Context<AppEnv>, event: "leave.requested" | "leave.approved" | "leave.declined" | "leave.cancelled" | "leave.recorded", actorId: string, text: string, requestId: string): Promise<BatchItem<"sqlite">[]> {
  return activityItems(db, c.env, { event, actorId, text, place: "Leave", link: `/leave/?tab=requests&request=${encodeURIComponent(requestId)}` });
}
