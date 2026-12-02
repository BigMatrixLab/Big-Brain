import type { PersonRef } from "./core";
import type { DayKey } from "./finance";

// Types for the cross-module actions (docs/01-product/connected-plan.md, Phase 3).

/** GET /v1/leave/availability query. At most 50 people and 62 days. */
export interface LeaveAvailabilityQuery {
  userIds: string[];
  from: DayKey;
  to: DayKey;
}

/** A person who is on approved leave in the range. Redacted for every viewer: no type, no reason. */
export interface LeaveAvailabilityPerson {
  userId: string;
  name: string;
  /** Working days (Sunday to Thursday, not holidays) in the range with approved leave, Dhaka day keys. */
  days: DayKey[];
}

/** GET /v1/leave/availability: who among the people asked about is off, and who is deactivated. */
export interface LeaveAvailability {
  from: DayKey;
  to: DayKey;
  onLeave: LeaveAvailabilityPerson[];
  /** Asked-about ids whose account is deactivated. */
  inactive: string[];
}

/** GET /v1/projects/:id/cards/:cardId/mentions: a chat message that mentions the card's reference. */
export interface CardChatMention {
  conversationId: string;
  conversationName: string;
  messageId: string;
  author: PersonRef | null;
  /** A short piece of the message around the reference. */
  excerpt: string;
  /** ISO time the message was sent. */
  at: string;
}

/** POST /v1/projects/:id/cards/:cardId/discuss: the message that was posted to the project channel. */
export interface CardDiscussResult {
  conversationId: string;
  messageId: string;
}

/** POST /v1/meetings/:id/action-items/cards (and the single :itemId/card call): a card made from an action item. */
export interface MeetingItemCardResult {
  itemId: string;
  cardId: string;
  /** Card reference such as "SCR-46". */
  reference: string;
  projectId: string;
}
