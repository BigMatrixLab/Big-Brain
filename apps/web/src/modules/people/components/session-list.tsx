"use client";

import { CalendarCheck, CircleCheck, Clock, LogOut, MapPin, Monitor, Smartphone } from "lucide-react";
import type { AccountSession } from "@big-brain/types";
import { formatDate, formatRelative } from "@big-brain/shared";
import { Button, StatusTag, cx } from "@big-brain/ui";
import { MetaChip } from "@/modules/logbook/components/meta-chip";
import { ROW_LINK } from "@/modules/dashboards/components/pieces";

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

/**
 * Devices signed in to an account, as list rows like Home and the Dashboard:
 * a device tile, the browser and device, and the facts as chips (city, last
 * active, signed in). This device gets a green bar and tag.
 */
export function SessionList({ sessions, onRevoke, busyId, className }: SessionListProps) {
  return (
    <ul className={cx("m-0 flex list-none flex-col p-0", className)} aria-label="Signed-in devices">
      {sessions.map((session) => {
        const Icon = DEVICE_ICON[session.device] ?? Monitor;
        const name = sessionName(session);
        const recent = Date.now() - Date.parse(session.lastActiveAt) < 2 * 60_000;
        return (
          <li key={session.id} className={cx(ROW_LINK, "bb-sessionrow", session.current ? "is-done" : recent ? "is-due-soon" : undefined)}>
            <span className="bb-sessionrow__device" aria-hidden>
              <Icon className="bb-ico" aria-hidden />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                <span className="bb-row__title type-ui truncate">
                  <span className="font-semibold">{name}</span>
                </span>
                {session.current ? (
                  <StatusTag tone="done" icon={CircleCheck} onPanel>
                    This device
                  </StatusTag>
                ) : null}
              </span>
              <span className="flex flex-wrap gap-1">
                <MetaChip icon={Clock} tone={session.current || recent ? "success" : undefined}>
                  {session.current ? "Active now" : activeWords(session.lastActiveAt)}
                </MetaChip>
                <MetaChip icon={MapPin}>{session.city}</MetaChip>
                <MetaChip icon={CalendarCheck}>Since {formatDate(session.signedInAt)}</MetaChip>
                <MetaChip className="bb-mono max-sm:hidden">{session.ip}</MetaChip>
              </span>
            </span>
            {!session.current && onRevoke ? (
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
