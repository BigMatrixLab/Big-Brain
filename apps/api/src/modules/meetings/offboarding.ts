import { schema, type Db } from "@big-brain/db";
import type { OffboardMeetingAction } from "@big-brain/types";
import { formatDateTime } from "@big-brain/shared";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { invalid } from "../../common/errors";
import { notifyItems } from "../../common/notify";
import type { Env } from "../../env";
import { seriesFirst, seriesRule } from "./load";
import { EXPAND_MS, expandOccurrences } from "./recurrence";

/*
 * Exported services of the meetings module for offboarding: the future meetings a person organises,
 * and batch statements that hand them to someone else or cancel them. A series is handled as a whole.
 */

type Item = BatchItem<"sqlite">;
const m = schema.meetings;
const s = schema.meetingSeries;

export interface OrganisedMeeting {
  /** A meeting id, or a series id when `series` is true. */
  id: string;
  series: boolean;
  title: string;
  /** Start of the meeting, or of the next occurrence of a series (ms). */
  startsAt: number;
  projectId: string | null;
  inviteeIds: string[];
}

/** Future, not cancelled meetings and live series a person organises (3 queries). */
export async function organisedMeetings(db: Db, personId: string, nowMs: number): Promise<OrganisedMeeting[]> {
  const rows = await db.select().from(m).where(and(eq(m.organizerId, personId), gt(m.endsAt, nowMs), isNull(m.cancelledAt), isNull(m.seriesId))).all();
  const invitees = rows.length > 0 ? await db.select().from(schema.meetingInvitees).where(inArray(schema.meetingInvitees.meetingId, rows.map((r) => r.id))).all() : [];
  const out: OrganisedMeeting[] = rows.map((r) => ({
    id: r.id,
    series: false,
    title: r.title,
    startsAt: r.startsAt,
    projectId: r.projectId,
    inviteeIds: invitees.filter((i) => i.meetingId === r.id).map((i) => i.userId),
  }));
  const allSeries = await db.select().from(s).where(and(eq(s.organizerId, personId), isNull(s.endedAt))).all();
  for (const series of allSeries) {
    const next = expandOccurrences(seriesRule(series), seriesFirst(series), { from: nowMs, to: nowMs + EXPAND_MS })[0];
    if (!next) continue;
    out.push({ id: series.id, series: true, title: series.title, startsAt: next.start, projectId: series.projectId, inviteeIds: series.inviteeIds });
  }
  return out.sort((a, b) => a.startsAt - b.startsAt);
}

/**
 * Batch statements for handing over or cancelling a person's future meetings, with notices:
 * the new organiser hears about a handover, invitees hear about a cancellation (about 3 queries
 * plus 2 per notice group). Items not in `organisedMeetings` are refused.
 */
export async function offboardMeetingItems(
  db: Db,
  env: Env,
  input: { personId: string; actorId: string; actorName: string; actions: readonly OffboardMeetingAction[]; now: number },
): Promise<{ items: Item[]; lines: string[] }> {
  if (input.actions.length === 0) return { items: [], lines: [] };
  const mine = new Map((await organisedMeetings(db, input.personId, input.now)).map((x) => [x.id, x]));
  const targets = [...new Set(input.actions.flatMap((a) => (a.action === "handover" ? [a.to] : [])))];
  const users = targets.length > 0 ? await db.select({ id: schema.users.id, name: schema.users.name, status: schema.users.status }).from(schema.users).where(inArray(schema.users.id, targets)).all() : [];
  const user = new Map(users.map((u) => [u.id, u]));
  const items: Item[] = [];
  const lines: string[] = [];
  const seen = new Set<string>();
  const handedTo = new Map<string, string[]>();
  const cancelled: OrganisedMeeting[] = [];
  for (const a of input.actions) {
    const meeting = mine.get(a.meetingId);
    if (!meeting) invalid("One of the meetings is not organised by this person any more. Reload the list.", { meetingId: a.meetingId });
    if (seen.has(a.meetingId)) invalid("A meeting can only be listed once.", { meetingId: a.meetingId });
    seen.add(a.meetingId);
    if (a.action === "handover") {
      const to = user.get(a.to);
      if (!to || to.status !== "active" || a.to === input.personId) invalid(`Pick an active person to organise ${meeting.title}.`, { meetingId: a.meetingId });
      if (meeting.series) {
        items.push(db.update(s).set({ organizerId: a.to, inviteeIds: meeting.inviteeIds.filter((id) => id !== a.to), updatedAt: input.now }).where(eq(s.id, meeting.id)));
        items.push(db.update(m).set({ organizerId: a.to, updatedAt: input.now }).where(and(eq(m.seriesId, meeting.id), eq(m.organizerId, input.personId), gt(m.startsAt, input.now))));
      } else {
        items.push(db.update(m).set({ organizerId: a.to, updatedAt: input.now }).where(eq(m.id, meeting.id)));
        items.push(db.delete(schema.meetingInvitees).where(and(eq(schema.meetingInvitees.meetingId, meeting.id), eq(schema.meetingInvitees.userId, a.to))));
      }
      handedTo.set(a.to, [...(handedTo.get(a.to) ?? []), meeting.title]);
      lines.push(`${meeting.title}: ${to.name} organises it now`);
    } else {
      if (meeting.series) {
        items.push(db.update(s).set({ endedAt: input.now, endedBy: input.actorId, updatedAt: input.now }).where(eq(s.id, meeting.id)));
        items.push(
          db
            .update(m)
            .set({ cancelledAt: input.now, cancelledBy: input.actorId, cancelReason: "The organiser left", updatedAt: input.now })
            .where(and(eq(m.seriesId, meeting.id), gt(m.endsAt, input.now), isNull(m.cancelledAt))),
        );
      } else {
        items.push(db.update(m).set({ cancelledAt: input.now, cancelledBy: input.actorId, cancelReason: "The organiser left", updatedAt: input.now }).where(eq(m.id, meeting.id)));
      }
      cancelled.push(meeting);
      lines.push(`${meeting.title}: cancelled`);
    }
  }
  for (const [to, titles] of handedTo) {
    items.push(
      ...(await notifyItems(db, env, {
        recipientIds: [to],
        kind: "meeting_changed",
        title: `${input.actorName} made you the organiser of ${titles.length === 1 ? (titles[0] as string) : `${titles.length} meetings`}`,
        body: titles.length > 1 ? titles.join(", ") : undefined,
        link: "/meetings/",
        actorId: input.actorId,
        push: true,
      })),
    );
  }
  for (const meeting of cancelled) {
    items.push(
      ...(await notifyItems(db, env, {
        recipientIds: meeting.inviteeIds,
        kind: "meeting_changed",
        title: `${input.actorName} cancelled ${meeting.title}`,
        body: `${formatDateTime(meeting.startsAt)}. The organiser left.`,
        link: "/meetings/",
        actorId: input.actorId,
        push: true,
      })),
    );
  }
  return { items, lines };
}
