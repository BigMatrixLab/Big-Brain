/**
 * A card counts as finished once its lane is Done or Review: the work itself is complete, and Review only waits
 * for a Lead or Overseer to approve it. The Done lane (the one flagged `done`) stays the approval lane: moving a
 * card into it records who approved it and when (Log Book import).
 */
export const REVIEW_LANE_PATTERN = /review/i;

export function isFinishedLane(lane: { name: string; done: boolean }): boolean {
  return lane.done || REVIEW_LANE_PATTERN.test(lane.name);
}
