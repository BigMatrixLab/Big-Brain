"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { ChannelDetail } from "@big-brain/types";
import { useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { MeetingFormSheet } from "@/modules/meetings/components/meeting-form-sheet";
import { meetingPrefill } from "../lib/meeting-prefill";

/**
 * "Schedule a meeting" for a channel: the meeting form with the channel's project and members filled in.
 * `onSchedule` is undefined when the viewer may not call that meeting (or for DMs), so the menu hides it.
 */
export function useScheduleMeeting(detail: ChannelDetail, viewerId: string) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const relevant = detail.kind !== "dm" && !detail.archived;
  // The form's own options: who may call a meeting, which projects, who is active.
  const options = useResource(() => (relevant ? api.meetings.options() : Promise.resolve(null)), [relevant, detail.id]);
  const planning = options.status === "ready" ? options.data : null;
  const prefill = useMemo(() => (planning ? meetingPrefill(detail, viewerId, planning) : null), [detail, viewerId, planning]);

  const sheet: ReactNode =
    planning && prefill?.allowed ? (
      <MeetingFormSheet
        open={open}
        onClose={() => setOpen(false)}
        options={planning}
        projectId={prefill.projectId}
        inviteeIds={prefill.inviteeIds}
        notice={prefill.notice}
        onSaved={(meeting) => {
          setOpen(false);
          toast({
            title: "Meeting created",
            description: `${meeting.invitees.length} ${meeting.invitees.length === 1 ? "person was" : "people were"} invited.`,
            action: { label: "View meeting", onClick: () => router.push(routes.meeting(meeting.id)) },
          });
        }}
      />
    ) : null;

  return { onSchedule: prefill?.allowed ? () => setOpen(true) : undefined, sheet };
}
