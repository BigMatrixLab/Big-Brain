import { schema, type Db } from "@big-brain/db";
import type { ActivityKind } from "@big-brain/types";
import { eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import { newId } from "../../lib/ids";

export interface ActivityDraft {
  kind: ActivityKind;
  summary: string;
}

/**
 * History rows for one change, plus the "last changed" stamps on the project (and
 * card). Put them in the same db.batch() as the change itself.
 */
export function activityItems(
  db: Db,
  input: { projectId: string; cardId?: string | null; actorId: string; now: number; events: ActivityDraft[] },
): BatchItem<"sqlite">[] {
  if (input.events.length === 0) return [];
  const items: BatchItem<"sqlite">[] = input.events.map((e) =>
    db.insert(schema.cardHistory).values({
      id: newId("his", input.now),
      projectId: input.projectId,
      cardId: input.cardId ?? null,
      actorId: input.actorId,
      kind: e.kind,
      summary: e.summary,
      at: input.now,
    }),
  );
  items.push(db.update(schema.projects).set({ updatedAt: input.now }).where(eq(schema.projects.id, input.projectId)));
  if (input.cardId) items.push(db.update(schema.cards).set({ updatedAt: input.now }).where(eq(schema.cards.id, input.cardId)));
  return items;
}
