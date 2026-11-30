"use client";

import { CircleX, RotateCcw, Undo2 } from "lucide-react";
import type { LeaveStatus, PersonRef } from "@big-brain/types";
import { Avatar, Button, EmptyState, StatusTag } from "@big-brain/ui";
import { PersonLink } from "@/shared/people/person-link";

/** Status as an icon and a word, never colour alone. */
export function LeaveStatusTag({ status, onPanel }: { status: LeaveStatus; onPanel?: boolean }) {
  switch (status) {
    case "pending":
      return <StatusTag status="pending" onPanel={onPanel} />;
    case "approved":
      return <StatusTag status="approved" onPanel={onPanel} />;
    case "declined":
      return (
        <StatusTag status="rejected" onPanel={onPanel}>
          Declined
        </StatusTag>
      );
    case "withdrawn":
      return (
        <StatusTag tone="neutral" icon={Undo2} onPanel={onPanel}>
          Withdrawn
        </StatusTag>
      );
    case "cancelled":
      return (
        <StatusTag tone="neutral" icon={CircleX} onPanel={onPanel}>
          Cancelled
        </StatusTag>
      );
  }
}

/** Avatar and name on one line. */
export function PersonLine({ person, className }: { person: PersonRef; className?: string }) {
  return (
    <span className={`inline-flex min-w-0 items-center gap-2 ${className ?? ""}`}>
      <Avatar name={person.name} color={person.role.color} src={person.avatarUrl} size="sm" />
      <PersonLink person={person} className="min-w-0 truncate text-text" />
    </span>
  );
}

/** What happened and Retry, for a list or panel that failed to load. */
export function LeaveError({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  return (
    <EmptyState
      alert
      icon={CircleX}
      title={title}
      className="bb-empty--danger"
      action={
        <Button icon={RotateCcw} onClick={onRetry}>
          Retry
        </Button>
      }
    >
      {message}
    </EmptyState>
  );
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Try again in a moment.";
}

/** What a list needs to know about loading: a ResourceResult fits, and so does a part of one (see `select`). */
export type Loaded<T> =
  | { status: "loading"; data?: undefined; error?: undefined }
  | { status: "error"; data?: undefined; error: { message: string } }
  | { status: "ready"; data: T; error?: undefined };

/** The same loading state with a part of the data. */
export function select<T, U>(r: Loaded<T>, pick: (data: T) => U): Loaded<U> {
  return r.status === "ready" ? { status: "ready", data: pick(r.data) } : r;
}
