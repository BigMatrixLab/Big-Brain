"use client";

import { AlarmClock, Calendar, CircleCheck, Clock } from "lucide-react";
import { StatusTag } from "@big-brain/ui";

/*
 * Card details are edited in the card form (card-form-modal.tsx) and shown read only in the sheet (card-facts.tsx).
 * What is left here is shared by both and by the list view.
 */

const DUE_TAG = {
  overdue: { tone: "red", icon: AlarmClock },
  "due-soon": { tone: "amber", icon: Clock },
  done: { tone: "done", icon: CircleCheck },
  upcoming: { tone: "neutral", icon: Calendar },
} as const;

/** Due state in words with its icon, so colour is never the only signal. */
export function DueTag({ state, text }: { state: keyof typeof DUE_TAG; text: string }) {
  const look = DUE_TAG[state];
  return (
    <StatusTag tone={look.tone} icon={look.icon}>
      {text}
    </StatusTag>
  );
}
