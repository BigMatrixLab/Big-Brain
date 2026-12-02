import type { Db } from "@big-brain/db";
import type { BatchItem } from "drizzle-orm/batch";
import { notifyItems } from "../../common/notify";
import type { Env } from "../../env";

/**
 * Notification, email and push rows telling one person funding calls were handed to them: one row each of
 * them, however many calls (1 query, for their email). Nothing when they gave it to themselves. Only
 * Superadmins can open the Fund tracker, so anyone else gets the news with no link.
 */
export async function fundCallAssignedItems(
  db: Db,
  env: Env,
  input: { toId: string; canOpenTracker: boolean; calls: readonly { id: string; title: string }[]; actor: { id: string; name: string } },
): Promise<BatchItem<"sqlite">[]> {
  const [first] = input.calls;
  if (!first || input.toId === input.actor.id) return [];
  const many = input.calls.length > 1;
  const link = input.canOpenTracker ? (many ? "/fund-tracker/" : `/fund-tracker/?card=${encodeURIComponent(first.id)}`) : null;
  const title = many ? `${input.actor.name} handed you ${input.calls.length} funding calls` : `${input.actor.name} handed you the funding call ${first.title}`;
  const body = many ? input.calls.map((x) => x.title).join(", ") : undefined;
  return notifyItems(db, env, {
    recipientIds: [input.toId],
    kind: "fund_call_assigned",
    title,
    body,
    link,
    actorId: input.actor.id,
    email: { subject: title, text: `${title}.\n${body ? `\n${body}\n` : ""}${link ? `\nOpen it: ${env.APP_URL ?? ""}${link}\n` : ""}` },
    push: true,
  });
}
