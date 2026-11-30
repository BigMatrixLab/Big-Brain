import type { Offboarding, OffboardInput } from "@big-brain/types";

/** An item left as it is. Leaving it out of the payload is how the API skips it. */
export const KEEP = "";
/** A card or fund call with nobody on it. */
export const UNASSIGN = "__none";
/** A meeting that is cancelled instead of handed over. */
export const CANCEL = "__cancel";

/** What the Superadmin picked for each thing the person holds. Keys are the item ids; values are KEEP, an action or a person id. */
export interface OffboardChoices {
  cards: Record<string, string>;
  /** Key `projectId:role`. A person id, or KEEP. */
  leads: Record<string, string>;
  meetings: Record<string, string>;
  /** Key `kind:id`. approve, reject, cancel or KEEP. */
  requests: Record<string, string>;
  fundCalls: Record<string, string>;
  /** Dhaka day, or null to deactivate now. */
  deactivateOn: string | null;
}

export function emptyChoices(): OffboardChoices {
  return { cards: {}, leads: {}, meetings: {}, requests: {}, fundCalls: {}, deactivateOn: null };
}

export const leadKey = (projectId: string, role: "lead" | "overseer") => `${projectId}:${role}`;
export const requestKey = (kind: "expense" | "leave", id: string) => `${kind}:${id}`;

const REQUEST_ACTIONS = new Set(["approve", "reject", "cancel"]);

/** The POST body: only the items that were given an answer. Anything else is skipped by the API. */
export function buildOffboardInput(held: Offboarding, c: OffboardChoices): OffboardInput {
  const input: OffboardInput = {};

  const cards = held.cards.filter((card) => (c.cards[card.id] ?? KEEP) !== KEEP).map((card) => ({ cardId: card.id, assignTo: c.cards[card.id] === UNASSIGN ? null : (c.cards[card.id] as string) }));
  if (cards.length > 0) input.cards = cards;

  const leads = held.leadership
    .filter((l) => (c.leads[leadKey(l.project.id, l.role)] ?? KEEP) !== KEEP)
    .map((l) => ({ projectId: l.project.id, role: l.role, replaceWith: c.leads[leadKey(l.project.id, l.role)] as string }));
  if (leads.length > 0) input.leads = leads;

  const meetings = held.meetings
    .filter((m) => (c.meetings[m.id] ?? KEEP) !== KEEP)
    .map((m) => (c.meetings[m.id] === CANCEL ? { meetingId: m.id, action: "cancel" as const } : { meetingId: m.id, action: "handover" as const, to: c.meetings[m.id] as string }));
  if (meetings.length > 0) input.meetings = meetings;

  const requests = held.requests
    .filter((r) => REQUEST_ACTIONS.has(c.requests[requestKey(r.kind, r.id)] ?? KEEP))
    .map((r) => ({ kind: r.kind, id: r.id, action: c.requests[requestKey(r.kind, r.id)] as "approve" | "reject" | "cancel" }));
  if (requests.length > 0) input.requests = requests;

  const fundCalls = held.fundCalls.filter((f) => (c.fundCalls[f.id] ?? KEEP) !== KEEP).map((f) => ({ id: f.id, ownerId: c.fundCalls[f.id] === UNASSIGN ? null : (c.fundCalls[f.id] as string) }));
  if (fundCalls.length > 0) input.fundCalls = fundCalls;

  input.deactivateOn = c.deactivateOn;
  return input;
}

/** How many items have an answer, for the summary line above the button. */
export function answeredCount(input: OffboardInput): number {
  return (input.cards?.length ?? 0) + (input.leads?.length ?? 0) + (input.meetings?.length ?? 0) + (input.requests?.length ?? 0) + (input.fundCalls?.length ?? 0);
}
