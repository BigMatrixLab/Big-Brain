import type { schema } from "@big-brain/db";
import type { EntityId, MeetingKind } from "@big-brain/types";

export type MeetingRow = typeof schema.meetings.$inferSelect;
export type SeriesRow = typeof schema.meetingSeries.$inferSelect;
export type ActionRow = typeof schema.meetingActionItems.$inferSelect;
export type InviteeRow = typeof schema.meetingInvitees.$inferSelect;

/** A meeting as the rules see it: a stored row, or an occurrence expanded from a series (`stored` false). */
export interface MeetingRec {
  id: string;
  title: string;
  start: number;
  end: number;
  kind: MeetingKind;
  place: string | null;
  link: string | null;
  projectId: string | null;
  entityId: EntityId | null;
  organizerId: string;
  invitees: { personId: string; attended: boolean | null }[];
  agenda: string;
  notes: string;
  notesUpdatedAt: number | null;
  notesUpdatedBy: string | null;
  /** All action items including removed ones (`deletedAt`), in order. */
  actionItems: ActionRow[];
  cancelledAt: number | null;
  cancelReason: string | null;
  postToChannel: boolean;
  createdAt: number;
  updatedAt: number;
  seriesId: string | null;
  occurrenceOn: string | null;
  stored: boolean;
}

export const kindFromDb = (kind: "online" | "in_person"): MeetingKind => (kind === "in_person" ? "in-person" : "online");
export const kindToDb = (kind: MeetingKind): "online" | "in_person" => (kind === "in-person" ? "in_person" : "online");
