"use client";

import { useState } from "react";
import { Calendar, History } from "lucide-react";
import type { MeetingSummary } from "@big-brain/types";
import { EmptyState, Panel } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { MeetingRow } from "@/modules/meetings/components/meeting-row";
import { TabData } from "./profile-parts";

export function MeetingsTab({ personId, first }: { personId: string; first: string }) {
  const meetings = useResource(() => api.people.profileMeetings(personId), [personId]);
  const [now] = useState(() => Date.now());
  return (
    <TabData resource={meetings} label="their meetings">
      {(data) => (
        <div className="flex flex-col gap-5">
          <MeetingPanel title="Upcoming" icon={Calendar} meetings={data.upcoming} now={now} empty={`${first} has no upcoming meetings you can see.`} />
          <MeetingPanel title="Last 30 days" icon={History} meetings={data.recent} now={now} past empty="No meetings in the last 30 days." />
        </div>
      )}
    </TabData>
  );
}

function MeetingPanel({ title, icon: Icon, meetings, now, past, empty }: { title: string; icon: typeof Calendar; meetings: MeetingSummary[]; now: number; past?: boolean; empty: string }) {
  return (
    <Panel title={title} icon={Icon} meta={`${meetings.length}`} bodyClassName="p-0">
      {meetings.length === 0 ? (
        <EmptyState icon={Icon} title="No meetings" headingLevel={4}>
          {empty}
        </EmptyState>
      ) : (
        <ul className="m-0 list-none p-0" aria-label={title}>
          {meetings.map((m) => (
            <MeetingRow key={`${m.id}-${m.start}`} meeting={m} now={now} past={past} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
