"use client";

import { CircleCheck, LogOut, MapPin, Monitor, Smartphone } from "lucide-react";
import type { AccountSession } from "@big-brain/types";
import { formatDate, formatRelative } from "@big-brain/shared";
import { Button, StatusTag, cx } from "@big-brain/ui";

const DEVICE_ICON = { desktop: Monitor, phone: Smartphone, tablet: Smartphone } as const;

/** "Chrome on Windows PC". */
export function sessionName(session: Pick<AccountSession, "browser" | "deviceName">): string {
  return `${session.browser.replace(/\s+[\d.]+$/, "")} on ${session.deviceName}`;
}

/** "Active now" for the last two minutes, then "Active 3 h ago". */
export function activeWords(lastActiveAt: string, now: number = Date.now()): string {
  if (now - Date.parse(lastActiveAt) < 2 * 60_000) return "Active now";
  const relative = formatRelative(lastActiveAt, now);
  if (relative.endsWith("ago")) return `Active ${relative}`;
  if (relative === "Yesterday") return "Active yesterday";
  return `Last active ${relative}`;
}

export interface SessionListProps {
  sessions: AccountSession[];
  /** Signs out one session. Not offered for the current one. */
  onRevoke?: (session: AccountSession) => void;
  /** Session being signed out, for the busy button. */
  busyId?: string | null;
  className?: string;
}

/** Devices signed in to an account: device, browser, city, last active; this device marked. */
export function SessionList({ sessions, onRevoke, busyId, className }: SessionListProps) {
  return (
    <ul className={cx("m-0 flex list-none flex-col p-0", className)}>
      {sessions.map((session) => {
        const Icon = DEVICE_ICON[session.device];
        const name = sessionName(session);
        return (
          <li key={session.id} className="flex flex-wrap items-center gap-3 border-separator py-3 not-first:border-t">
            <span className="bb-icon-tile bb-icon-tile--sm" aria-hidden>
              <Icon className="bb-ico" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="type-ui font-semibold text-text">{name}</span>
                {session.current ? <StatusTag tone="done" icon={CircleCheck}>This device</StatusTag> : null}
              </span>
              <span className="type-meta flex flex-wrap items-center gap-x-2 text-text-muted">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="bb-ico" aria-hidden />
                  {session.city}
                </span>
                <span aria-hidden>·</span>
                <span>{session.current ? "Active now" : activeWords(session.lastActiveAt)}</span>
              </span>
              <span className="type-meta text-text-muted">Signed in {formatDate(session.signedInAt)}</span>
            </span>
            {onRevoke && !session.current ? (
              <Button
                size="sm"
                variant="secondary"
                icon={LogOut}
                busy={busyId === session.id}
                busyLabel="Signing out..."
                aria-label={`Sign out ${name}`}
                onClick={() => onRevoke(session)}
              >
                Sign out
              </Button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
