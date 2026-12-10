// Same shapes as `ChatPollView` and `SendPollInput` in @big-brain/types (shared does not depend on types).
export interface ChatPollView {
  question: string;
  options: { text: string; votes: number; mine: boolean }[];
  multiple: boolean;
  closesAt: string | null;
  closedAt: string | null;
  closed: boolean;
  totalVoters: number;
}

export interface SendPollInput {
  question: string;
  options: string[];
  multiple: boolean;
  durationMinutes: number | null;
}

/** Votes as stored: person id to the option positions they picked. */
export type PollVotes = Record<string, number[]>;

/** A new poll with no votes. `now` is Unix ms; the close time is computed here so client and server agree. */
export function newPoll(input: SendPollInput, now: number): ChatPollView {
  return {
    question: input.question.trim(),
    options: input.options.map((text) => ({ text: text.trim(), votes: 0, mine: false })),
    multiple: input.multiple,
    closesAt: input.durationMinutes === null ? null : new Date(now + input.durationMinutes * 60_000).toISOString(),
    closedAt: null,
    closed: false,
    totalVoters: 0,
  };
}

export function isPollClosed(poll: Pick<ChatPollView, "closesAt" | "closedAt">, now: number): boolean {
  return poll.closedAt !== null || (poll.closesAt !== null && Date.parse(poll.closesAt) <= now);
}

/** The poll as one viewer sees it: counts from the votes, their own picks, and whether it has closed. */
export function viewPoll(stored: ChatPollView, votes: PollVotes, viewerId: string, now: number): ChatPollView {
  const counts = stored.options.map(() => 0);
  let voters = 0;
  for (const picked of Object.values(votes)) {
    const valid = picked.filter((i) => i >= 0 && i < counts.length);
    if (valid.length === 0) continue;
    voters += 1;
    for (const i of new Set(valid)) counts[i] = (counts[i] ?? 0) + 1;
  }
  const mine = new Set(votes[viewerId] ?? []);
  return {
    ...stored,
    options: stored.options.map((o, i) => ({ text: o.text, votes: counts[i] ?? 0, mine: mine.has(i) })),
    closed: isPollClosed(stored, now),
    totalVoters: voters,
  };
}

/** The picks to store for a vote, or an error message. Single-choice polls keep one pick. */
export function checkVote(poll: ChatPollView, picks: number[], now: number): { ok: true; picks: number[] } | { ok: false; message: string } {
  if (isPollClosed(poll, now)) return { ok: false, message: "This poll is closed." };
  const unique = [...new Set(picks)];
  if (unique.some((i) => i < 0 || i >= poll.options.length)) return { ok: false, message: "Pick one of the options." };
  if (!poll.multiple && unique.length > 1) return { ok: false, message: "Pick one option." };
  return { ok: true, picks: unique };
}
