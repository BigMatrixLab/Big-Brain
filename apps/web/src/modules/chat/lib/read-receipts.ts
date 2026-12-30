import type { ChatPerson, ChatReadPosition } from "@big-brain/types";
import type { ViewMessage } from "./chat-view";

/*
 * Read receipts, as in Messenger: each person's avatar sits under the last message they have read, and moves down as
 * they read on. Used by the conversation and by an open thread, each with its own read positions.
 */

/** The same list with this person moved forward. Never back; the list itself when nothing changes. */
export function withRead(reads: ChatReadPosition[], personId: string, at: string): ChatReadPosition[] {
  const now = reads.find((r) => r.personId === personId);
  if (now && Date.parse(now.at) >= Date.parse(at)) return reads;
  return [...reads.filter((r) => r.personId !== personId), { personId, at }];
}

/** Has this person read this message? A secret message counts only for the people who can see it. */
function hasRead(view: ViewMessage, read: ChatReadPosition): boolean {
  const secretTo = view.record?.secretTo;
  return Date.parse(read.at) >= Date.parse(view.data.createdAt) && (!secretTo || secretTo.includes(read.personId));
}

/** Your own messages say "Sent" until someone has read them; from then on the avatars say it. */
export function withoutSentOnceSeen(views: ViewMessage[], reads: ChatReadPosition[]): ViewMessage[] {
  return views.map((view) => (view.data.status === "sent" && reads.some((r) => hasRead(view, r)) ? { ...view, data: { ...view.data, status: undefined } } : view));
}

/**
 * Who to show under which message. `messages` are the ones on screen, oldest first. Join lines and activity lines carry
 * nobody. Someone whose last read message is their own is not shown: writing it says as much.
 */
export function placeReceipts(messages: ViewMessage[], reads: ChatReadPosition[], people: ChatPerson[]): Map<string, ChatPerson[]> {
  const places = new Map<string, ChatPerson[]>();
  const byId = new Map(people.map((p) => [p.id, p]));
  const newestFirst = messages.filter((m) => m.record && !m.deleted && m.data.kind !== "system").reverse();
  for (const read of [...reads].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const person = byId.get(read.personId);
    const last = person && newestFirst.find((m) => hasRead(m, read));
    if (!person || !last || last.data.author?.id === person.id) continue;
    places.set(last.data.id, [...(places.get(last.data.id) ?? []), person]);
  }
  return places;
}
