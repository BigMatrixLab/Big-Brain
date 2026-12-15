import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import type { Context } from "hono";
import type { AppEnv } from "../../env";
import { callConversation } from "./do-client";
import { projectConversationId } from "./ids";

/*
 * Project activity in the project's channel: an event line naming the person ("Farhan Mahmud created SCR-42 Fix
 * login"), so the channel shows in order who did what. Event lines notify nobody, leave unread counts alone and do
 * not move the channel up the list. The projects and meetings modules call this after their change is saved.
 */

export interface ProjectActivity {
  projectId: string;
  /** Who did it and what: "Farhan Mahmud updated SCR-42 Fix login". */
  head: string;
  /** What changed, for lines that merge: "set the due date to 20 Nov 2026". */
  detail?: string;
  /** Lines with the same key within 5 minutes become one (one person editing one card). */
  mergeKey?: string;
}

/**
 * Posts the line. A project without a channel, or with an archived one, gets none. A failure is logged and never
 * fails the change that caused it: the change is saved already and stays in the project's Activity tab.
 */
export async function postProjectActivity(c: Context<AppEnv>, actorId: string, activity: ProjectActivity): Promise<void> {
  try {
    const id = projectConversationId(activity.projectId);
    const conv = await c.var.db.select({ archivedAt: schema.conversations.archivedAt }).from(schema.conversations).where(eq(schema.conversations.id, id)).get();
    if (!conv || conv.archivedAt) return;
    await callConversation(c, id, actorId, {
      op: "activity",
      head: activity.head,
      ...(activity.detail ? { detail: activity.detail } : {}),
      ...(activity.mergeKey ? { mergeKey: activity.mergeKey } : {}),
    });
  } catch (error) {
    console.error("Project activity line failed", error);
  }
}
