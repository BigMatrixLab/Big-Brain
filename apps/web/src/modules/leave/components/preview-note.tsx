"use client";

import type { ReactNode } from "react";
import { CircleAlert, Clock, Info } from "lucide-react";
import { leaveDaysLabel } from "@big-brain/shared";
import type { PreviewState } from "./use-leave-preview";

/** "Uses 2 days, 8 left after." or the reason the request cannot be sent. Announced politely as it changes. */
export function PreviewNote({ state }: { state: PreviewState }) {
  let body: ReactNode = null;
  if (state.status === "loading") {
    body = (
      <span className="bb-muted inline-flex items-center gap-2">
        <Clock className="bb-ico" aria-hidden />
        Counting the days...
      </span>
    );
  } else if (state.status === "error") {
    body = (
      <span className="bb-notice is-danger inline-flex items-start gap-2 text-danger">
        <CircleAlert className="bb-ico mt-0.5 shrink-0" aria-hidden />
        {state.message}
      </span>
    );
  } else if (state.status === "ready") {
    const { preview } = state;
    if (preview.problem) {
      body = (
        <span className="bb-notice is-danger inline-flex items-start gap-2 text-danger">
          <CircleAlert className="bb-ico mt-0.5 shrink-0" aria-hidden />
          {preview.problem}
        </span>
      );
    } else {
      const uses = `Uses ${leaveDaysLabel(preview.halfDays)}`;
      const after = preview.afterHalfDays === null ? "No limit for this type." : `${leaveDaysLabel(Math.max(0, preview.afterHalfDays))} left after.`;
      body = (
        <span className="bb-notice inline-flex items-start gap-2 standard:text-text">
          <Info className="bb-ico mt-0.5 shrink-0 text-accent-text" aria-hidden />
          <span>
            {uses}. {after}
          </span>
        </span>
      );
    }
  }
  return (
    <div className="type-ui min-h-6" aria-live="polite" data-testid="leave-preview">
      {body}
    </div>
  );
}
