"use client";

import { useResource } from "@/shared/data/use-resource";
import { api } from "@/shared/api/client";

/** Chat messages in the project's channel that name the card (at most 10, newest first). */
export function useCardMentions(projectId: string, cardKey: string) {
  return useResource(() => api.projects.cardMentions(projectId, cardKey), [projectId, cardKey]);
}
