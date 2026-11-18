"use client";

import { useCallback, useState } from "react";
import type { MeetingResponse, MeetingSummary } from "@big-brain/types";
import { ApiError } from "@big-brain/api-client";
import { useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";

/**
 * Answers a meeting optimistically: `apply` updates the page at once, and is
 * called again with the old answer if the API refuses, with a toast saying so.
 */
export function useRespond(apply: (id: string, response: MeetingResponse | null) => void) {
  const { toast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const respond = useCallback(
    async (meeting: Pick<MeetingSummary, "id" | "title" | "myResponse">, response: MeetingResponse) => {
      const before = meeting.myResponse;
      setBusyId(meeting.id);
      apply(meeting.id, response);
      try {
        await api.meetings.respond(meeting.id, response);
      } catch (error) {
        apply(meeting.id, before);
        toast({
          tone: "danger",
          title: "Could not save your answer",
          description: error instanceof ApiError ? error.message : "Try again in a moment.",
          action: { label: "Try again", onClick: () => void respond(meeting, response) },
        });
      } finally {
        setBusyId((current) => (current === meeting.id ? null : current));
      }
    },
    [apply, toast],
  );

  return { respond, busyId };
}

/** Replaces one meeting's answer in a list. */
export function withResponse<T extends MeetingSummary>(list: T[], id: string, response: MeetingResponse | null): T[] {
  return list.map((m) => (m.id === id ? { ...m, myResponse: response } : m));
}
