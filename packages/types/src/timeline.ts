import type { PersonRef } from "./core";

// Types for the activity timelines (docs/01-product/connected-plan.md, Phase 4).
// GET /v1/people/:id/timeline and GET /v1/projects/:id/timeline.

/** The module an event came from. */
export type TimelineKind = "card" | "finance" | "fund_tracker" | "leave" | "document" | "audit";

export interface TimelineEvent {
  /** Unique across sources: "<source>:<row id>". */
  id: string;
  /** ISO 8601, UTC. */
  at: string;
  kind: TimelineKind;
  /** Sentence after the actor's name: "approved expense request EXP-0187". Never holds salaries or file contents. */
  summary: string;
  actor: PersonRef | null;
  /** Web route of the item, when the viewer has a page for it. */
  href?: string;
}

/** One page of a timeline, newest first. `nextCursor` is opaque; pass it as `before` for older events. */
export interface TimelinePage {
  events: TimelineEvent[];
  nextCursor: string | null;
}

export interface TimelineQuery {
  before?: string;
  limit?: number;
}
