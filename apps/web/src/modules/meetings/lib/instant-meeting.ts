/** A group message holds up to 9 people, the caller included (the chat API's limit). */
export const INSTANT_MEETING_MAX = 8;

/** What is wrong with the people picked for Meet now, if anything. */
export function instantMeetingProblem(ids: readonly string[]): string | undefined {
  if (ids.length === 0) return "Pick at least one person to call.";
  if (ids.length > INSTANT_MEETING_MAX) return `Pick up to ${INSTANT_MEETING_MAX} people. For a bigger group, join a project or channel room.`;
  return undefined;
}
