"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Video } from "lucide-react";
import type { MeetingSummary } from "@big-brain/types";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { meetingTarget } from "../lib/meeting-target";

const MINUTE = 60_000;

function useNow(stepMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), stepMs);
    return () => window.clearInterval(id);
  }, [stepMs]);
  return now;
}

/** Join meeting in a project channel's header, so nobody has to go to the project page to join. */
export function ProjectMeetingButton({ projectId }: { projectId: string }) {
  const now = useNow(MINUTE);
  const meetings = useResource(() => api.meetings.list({ projectId, range: "upcoming" }), [projectId]);
  const channels = useResource(() => api.voice.channels(), [projectId]);
  // Pick up meetings added while the channel is open, every 5 minutes.
  const reloadMeetings = meetings.reload;
  useEffect(() => {
    const id = window.setInterval(reloadMeetings, 5 * MINUTE);
    return () => window.clearInterval(id);
  }, [reloadMeetings]);

  // Keep the last list while a reload runs, so the button does not change target for a moment.
  const [list, setList] = useState<MeetingSummary[]>([]);
  useEffect(() => {
    if (meetings.status === "ready") setList(meetings.data);
  }, [meetings.status, meetings.data]);
  const channel = channels.status === "ready" ? (channels.data.find((c) => c.projectId === projectId && c.enabled) ?? null) : null;
  const target = meetingTarget(`${routes.project(projectId)}&tab=meetings`, list, channel, now);
  const cls = "bb-btn bb-btn--secondary bb-btn--sm shrink-0";
  const label = (
    <>
      <Video className="bb-ico" aria-hidden />
      <span className="hidden sm:inline">Join meeting</span>
    </>
  );

  if (target.kind === "external") {
    const name = `Join meeting: ${target.title}, ${target.detail} (opens in a new tab)`;
    return (
      <a className={cls} href={target.href} target="_blank" rel="noopener noreferrer" aria-label={name} title={name}>
        {label}
      </a>
    );
  }
  if (target.kind === "room") {
    const name = `Join meeting: ${target.title}, ${target.detail}`;
    return (
      <Link className={cls} href={routes.voice(target.roomId)} aria-label={name} title={name}>
        {label}
      </Link>
    );
  }
  const name = "Join meeting: no meeting is on now. Open the project's meetings";
  return (
    <Link className={cls} href={target.href} aria-label={name} title={name}>
      {label}
    </Link>
  );
}
