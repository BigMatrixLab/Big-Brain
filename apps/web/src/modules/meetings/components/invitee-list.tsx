"use client";

import { useState } from "react";
import { CircleCheck, CircleX, Users } from "lucide-react";
import type { Meeting } from "@big-brain/types";
import { ApiError } from "@big-brain/api-client";
import { Avatar, Button, Checkbox, RoleName, StatusTag, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { OrganizerTag } from "./meeting-tags";

/** "5 invited", or once attendance is recorded "4 came, 1 absent". */
export function peopleSummary(meeting: Pick<Meeting, "invitees">): string {
  const recorded = meeting.invitees.filter((i) => i.attended !== null);
  if (recorded.length === 0) return `${meeting.invitees.length} invited`;
  const came = recorded.filter((i) => i.attended).length;
  return `${came} came, ${recorded.length - came} absent`;
}

export interface InviteeListProps {
  meeting: Meeting;
  /** Replaces the meeting after attendance is saved. */
  onMeetingChange: (meeting: Meeting) => void;
}

/**
 * The organiser and everyone invited, with their answers. After the meeting
 * starts, the organiser can record who came; everyone then sees Came or Absent.
 */
export function InviteeList({ meeting, onMeetingChange }: InviteeListProps) {
  const { toast } = useToast();
  const [recording, setRecording] = useState(false);
  const [came, setCame] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const recorded = meeting.invitees.some((i) => i.attended !== null);
  const canRecord = meeting.permissions.canRecordAttendance;

  const startRecording = () => {
    setCame(
      recorded
        ? meeting.invitees.filter((i) => i.attended).map((i) => i.person.id)
        : meeting.invitees.map((i) => i.person.id),
    );
    setRecording(true);
  };

  const saveAttendance = async () => {
    setSaving(true);
    try {
      const updated = await api.meetings.setAttendance(meeting.id, came);
      onMeetingChange(updated);
      setRecording(false);
      toast({ title: "Attendance saved", description: `${came.length} of ${meeting.invitees.length} came.` });
    } catch (error) {
      toast({ tone: "danger", title: "Could not save attendance", description: error instanceof ApiError ? error.message : "Try again in a moment." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
        <li className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2">
            <Avatar name={meeting.organizer.name} color={meeting.organizer.role.color} src={meeting.organizer.avatarUrl} size="sm" />
            <RoleName name={meeting.organizer.name} color={meeting.organizer.role.color} className="truncate type-ui" />
          </span>
          <OrganizerTag onPanel />
        </li>
        {meeting.invitees.map((invitee) => {
          const id = `came-${invitee.person.id}`;
          return (
            <li key={invitee.person.id} className="flex items-center justify-between gap-3">
              {recording ? (
                <Checkbox
                  id={id}
                  label={invitee.person.name}
                  checked={came.includes(invitee.person.id)}
                  onCheckedChange={(checked) =>
                    setCame((list) => (checked ? [...list, invitee.person.id] : list.filter((p) => p !== invitee.person.id)))
                  }
                />
              ) : (
                <span className="flex min-w-0 items-center gap-2">
                  <Avatar name={invitee.person.name} color={invitee.person.role.color} src={invitee.person.avatarUrl} size="sm" />
                  <RoleName name={invitee.person.name} color={invitee.person.role.color} className="truncate type-ui" />
                </span>
              )}
              {!recording && invitee.attended !== null && (
                <span className="flex shrink-0 items-center gap-1.5">
                  {invitee.attended ? (
                    <StatusTag tone="done" icon={CircleCheck} onPanel>
                      Came
                    </StatusTag>
                  ) : (
                    <StatusTag tone="neutral" icon={CircleX} onPanel>
                      Absent
                    </StatusTag>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {canRecord &&
        (recording ? (
          <div className="flex flex-wrap gap-2 border-t border-separator pt-3">
            <Button size="sm" variant="secondary" onClick={() => setRecording(false)}>
              Close
            </Button>
            <Button size="sm" icon={Users} busy={saving} busyLabel="Saving..." onClick={() => void saveAttendance()}>
              Save attendance
            </Button>
          </div>
        ) : (
          <div className="border-t border-separator pt-3">
            <Button size="sm" variant="secondary" icon={Users} onClick={startRecording}>
              {recorded ? "Change attendance" : "Record attendance"}
            </Button>
          </div>
        ))}
    </div>
  );
}
