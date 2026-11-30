"use client";

import { useEffect, useState } from "react";
import type { LeavePart, LeavePreview } from "@big-brain/types";
import { isDayKey } from "@big-brain/shared";
import { api } from "@/shared/api/client";

export type PreviewState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; preview: LeavePreview }
  | { status: "error"; message: string };

/**
 * The days a request would use and the balance after, from the API as the person changes the form.
 * Waits a moment after the last change, and ignores answers that arrive late.
 */
export function useLeavePreview(enabled: boolean, query: { typeId: string; start: string; end: string; part: LeavePart }): PreviewState {
  const [state, setState] = useState<PreviewState>({ status: "idle" });
  const { typeId, start, end, part } = query;
  const complete = enabled && Boolean(typeId) && isDayKey(start) && isDayKey(end) && end >= start;

  useEffect(() => {
    if (!complete) {
      setState({ status: "idle" });
      return;
    }
    let cancelled = false;
    setState({ status: "loading" });
    const timer = setTimeout(() => {
      api.leave.preview({ typeId, start, end, part: start === end ? part : "full" }).then(
        (preview) => !cancelled && setState({ status: "ready", preview }),
        (error: unknown) => !cancelled && setState({ status: "error", message: error instanceof Error ? error.message : "Could not work out the days. Try again." }),
      );
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [complete, typeId, start, end, part]);

  return state;
}
