"use client";

import { api } from "@/shared/api/client";
import { TimelineList } from "@/shared/timeline/timeline-list";

/** Activity tab: card, money, leave, document and audit events about this person, as far as the viewer may see them. */
export function TimelineTab({ personId, first }: { personId: string; first: string }) {
  return (
    <TimelineList
      load={(before) => api.timeline.person(personId, { before })}
      deps={[personId]}
      emptyHint={`What ${first} does in Big Brain shows here, newest first.`}
    />
  );
}
