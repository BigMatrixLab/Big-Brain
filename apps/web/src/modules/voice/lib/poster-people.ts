import type { VoicePerson } from "@big-brain/types";

export interface PosterRoster {
  /** Invited and in the room, in the order they were invited. */
  here: VoicePerson[];
  /** Invited and not in the room yet. */
  waiting: VoicePerson[];
  /** In the room but not on the invite list (an Admin, or someone added late). */
  guests: VoicePerson[];
}

/** Splits the invite list by who is in the room, so the poster can show both lists. */
export function posterRoster(invited: readonly VoicePerson[], inRoom: readonly VoicePerson[]): PosterRoster {
  const present = new Set(inRoom.map((p) => p.id));
  const expected = new Set(invited.map((p) => p.id));
  return {
    here: invited.filter((p) => present.has(p.id)),
    waiting: invited.filter((p) => !present.has(p.id)),
    guests: inRoom.filter((p) => !expected.has(p.id)),
  };
}

/** Who just arrived between two snapshots of the room, never the viewer. */
export function newcomers(before: ReadonlySet<string>, inRoom: readonly VoicePerson[], myId: string): VoicePerson[] {
  return inRoom.filter((p) => p.id !== myId && !before.has(p.id));
}
