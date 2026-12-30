import type { ChatPerson } from "@big-brain/types";
import { SeenBy } from "@big-brain/ui";

/** The avatars of everyone who has read up to the message above. Nothing when nobody's last read message is that one. */
export function MessageReceipts({ people }: { people: ChatPerson[] | undefined }) {
  if (!people) return null;
  return <SeenBy people={people.map((p) => ({ id: p.id, name: p.name, color: p.role.color, src: p.avatarUrl }))} />;
}
