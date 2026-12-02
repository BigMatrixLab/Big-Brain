"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError } from "@big-brain/api-client";
import type { MeetingActionItem, MeetingItemCardResult } from "@big-brain/types";
import { useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { withCards } from "../lib/make-cards";

type Update = (update: (items: MeetingActionItem[]) => MeetingActionItem[]) => void;

/**
 * "Make a card" for one action item and "Make cards from all". `busy` is the item id being converted,
 * or "all"; the buttons show their loading state from it.
 */
export function useMakeCards(meetingId: string, onChange: Update) {
  const { toast } = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, request: () => Promise<MeetingItemCardResult[]>) => {
    setBusy(key);
    try {
      const made = await request();
      onChange((list) => withCards(list, made));
      const first = made[0];
      if (!first) {
        toast({ title: "Every action item already has a card" });
        return;
      }
      toast({
        title: made.length === 1 ? `Card ${first.reference} added to the board` : `${made.length} cards added to the board`,
        action: { label: "Open board", onClick: () => router.push(routes.board(first.projectId, made.length === 1 ? first.reference : undefined)) },
      });
    } catch (error) {
      toast({ tone: "danger", title: "Could not add to the board", description: error instanceof ApiError ? error.message : "Try again in a moment." });
    } finally {
      setBusy(null);
    }
  };

  return {
    busy,
    makeCard: (item: MeetingActionItem) => run(item.id, async () => [await api.meetings.makeCardFromActionItem(meetingId, item.id)]),
    makeAll: () => run("all", () => api.meetings.makeCardsFromActionItems(meetingId)),
  };
}
