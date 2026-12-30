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

/** Who to show under a message. */
export interface Receipts {
  /** They have read it. */
  seen: ChatPerson[];
  /** They have read everything before it, and cannot see this secret message. */
  outside: ChatPerson[];
}

function canSee(view: ViewMessage, personId: string): boolean {
  const secretTo = view.record?.secretTo;
  return !secretTo || secretTo.includes(personId);
}

/** Has this person read this message? A secret message counts only for the people who can see it. */
function hasRead(view: ViewMessage, read: ChatReadPosition): boolean {
  return Date.parse(read.at) >= Date.parse(view.data.createdAt) && canSee(view, read.personId);
}

/** Your own messages say "Sent" until someone has read them; from then on the avatars say it. */
export function withoutSentOnceSeen(views: ViewMessage[], reads: ChatReadPosition[]): ViewMessage[] {
  return views.map((view) => (view.data.status === "sent" && reads.some((r) => hasRead(view, r)) ? { ...view, data: { ...view.data, status: undefined } } : view));
}

/**
 * Who to show under which message. `messages` are the ones on screen, oldest first. Join lines and activity lines carry
 * nobody. Someone whose last read message is their own is not shown: writing it says as much. Secret messages that come
 * right after someone's last read message, and that they cannot see, do not hold them back: they move past, as `outside`.
 */
export function placeReceipts(messages: ViewMessage[], reads: ChatReadPosition[], people: ChatPerson[]): Map<string, Receipts> {
  const places = new Map<string, Receipts>();
  const byId = new Map(people.map((p) => [p.id, p]));
  const newestFirst = messages.filter((m) => m.record && !m.deleted && m.data.kind !== "system").reverse();
  for (const read of [...reads].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    const person = byId.get(read.personId);
    const last = newestFirst.findIndex((m) => hasRead(m, read));
    if (!person || last < 0 || newestFirst[last]?.data.author?.id === person.id) continue;
    let at = last;
    while (at > 0 && !canSee(newestFirst[at - 1]!, person.id)) at -= 1;
    const { id } = newestFirst[at]!.data;
    const here = places.get(id) ?? { seen: [], outside: [] };
    here[at === last ? "seen" : "outside"].push(person);
    places.set(id, here);
  }
  return places;
}
