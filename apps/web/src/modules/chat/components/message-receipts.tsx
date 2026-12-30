import type { ChatPerson } from "@big-brain/types";
import { SeenBy } from "@big-brain/ui";
import type { Receipts } from "../lib/read-receipts";

const face = (p: ChatPerson) => ({ id: p.id, name: p.name, color: p.role.color, src: p.avatarUrl });

/** The avatars of everyone who has read up to the message above. Nothing when nobody's last read message is that one. */
export function MessageReceipts({ receipts }: { receipts: Receipts | undefined }) {
  if (!receipts) return null;
  return <SeenBy people={receipts.seen.map(face)} outside={receipts.outside.map(face)} />;
}
