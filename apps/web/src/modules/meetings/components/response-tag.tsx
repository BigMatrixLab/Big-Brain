"use client";

import type { LucideIcon } from "lucide-react";
import { Check, CircleCheck, CircleDashed, CircleHelp, CircleX, Clock, Play, User } from "lucide-react";
import type { MeetingResponse, MeetingSummary } from "@big-brain/types";
import { Button, ButtonGroup, StatusTag, cx, type StatusTone } from "@big-brain/ui";
import { startsSoonLabel } from "../lib/time";

interface ResponseLook {
  label: string;
  tone: StatusTone;
  icon: LucideIcon;
}

/** Word, icon and tone for each answer. "No reply" is the absence of one. */
export const RESPONSE_LOOK: Record<MeetingResponse | "none", ResponseLook> = {
  yes: { label: "Going", tone: "done", icon: CircleCheck },
  maybe: { label: "Maybe", tone: "amber", icon: CircleHelp },
  no: { label: "Not going", tone: "neutral", icon: CircleX },
  none: { label: "No reply", tone: "neutral", icon: CircleDashed },
};

export function ResponseTag({ response, onPanel }: { response: MeetingResponse | null; onPanel?: boolean }) {
  const look = RESPONSE_LOOK[response ?? "none"];
  return (
    <StatusTag tone={look.tone} icon={look.icon} onPanel={onPanel}>
      {look.label}
    </StatusTag>
  );
}

export function OrganizerTag({ onPanel }: { onPanel?: boolean }) {
  return (
    <StatusTag tone="neutral" icon={User} onPanel={onPanel}>
      Organiser
    </StatusTag>
  );
}

export function CancelledTag({ onPanel }: { onPanel?: boolean }) {
  return (
    <StatusTag tone="red" icon={CircleX} onPanel={onPanel}>
      Cancelled
    </StatusTag>
  );
}

/** "On now" or "Starts in 20 min", for scheduled meetings close to now. */
export function TimingTag({ meeting, now, onPanel }: { meeting: Pick<MeetingSummary, "start" | "end" | "status">; now: number; onPanel?: boolean }) {
  if (meeting.status === "cancelled") return null;
  const label = startsSoonLabel(meeting.start, meeting.end, now);
  if (!label) return null;
  const live = label === "On now";
  return (
    <StatusTag tone={live ? "signal" : "amber"} icon={live ? Play : Clock} onPanel={onPanel}>
      {label}
    </StatusTag>
  );
}

const CHOICES: Array<{ value: MeetingResponse; label: string }> = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
  { value: "maybe", label: "Maybe" },
];

export interface QuickResponseProps {
  value: MeetingResponse | null;
  onChange: (response: MeetingResponse) => void;
  /** The meeting's title, for the group's accessible name. */
  title: string;
  busy?: boolean;
  size?: "sm" | "md";
  className?: string;
}

/**
 * Yes, No and Maybe as toggle buttons. The chosen one is tinted and marked
 * with a check and aria-pressed, so colour is not the only signal.
 */
export function QuickResponse({ value, onChange, title, busy, size = "sm", className }: QuickResponseProps) {
  return (
    <ButtonGroup aria-label={`Will you go to ${title}?`} className={cx("shrink-0", className)}>
      {CHOICES.map((choice) => {
        const pressed = value === choice.value;
        return (
          <Button
            key={choice.value}
            size={size}
            variant={pressed ? "default" : "secondary"}
            icon={pressed ? Check : undefined}
            aria-pressed={pressed}
            aria-disabled={busy || undefined}
            onClick={() => {
              if (!busy && !pressed) onChange(choice.value);
            }}
          >
            {choice.label}
          </Button>
        );
      })}
    </ButtonGroup>
  );
}
