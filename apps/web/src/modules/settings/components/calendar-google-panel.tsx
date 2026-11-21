"use client";

import { useState } from "react";
import { CalendarCheck, CircleCheck, CircleDashed, LogOut, RefreshCw } from "lucide-react";
import type { CalendarSettings, GoogleCalendarState } from "@big-brain/types";
import { formatDateTime } from "@big-brain/shared";
import { Alert, Button, Panel, StatusTag, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { ConfirmModal } from "@/modules/people/components/confirm-modal";

/**
 * Connect Google Calendar (direct sync): Big Brain writes events into the person's main
 * Google calendar within about a minute of a change, and only ever changes its own events.
 * Shown disabled until an admin sets up Google sign-in for this Big Brain.
 */
export function CalendarGooglePanel({ google, onChanged }: { google: GoogleCalendarState; onChanged: (settings: CalendarSettings) => void }) {
  const { toast } = useToast();
  const [connecting, setConnecting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = async () => {
    setConnecting(true);
    try {
      const { url } = await api.calendar.connectGoogle();
      window.location.assign(url);
    } catch (e) {
      setConnecting(false);
      toast({ tone: "danger", title: "Could not start Google sign-in", description: e instanceof Error ? e.message : undefined });
    }
  };

  const disconnect = async () => {
    setDisconnecting(true);
    setError(null);
    try {
      onChanged(await api.calendar.disconnectGoogle());
      setConfirmOpen(false);
      toast({ title: "Disconnecting Google Calendar", description: "Big Brain is removing the events it added. This takes about a minute." });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not disconnect. Try again.");
    } finally {
      setDisconnecting(false);
    }
  };

  const connected = google.status === "connected" || google.status === "needs_reconnect";

  return (
    <Panel title="Google Calendar sync" icon={RefreshCw} headingLevel={3}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="type-ui font-semibold text-text">Connect Google Calendar</span>
              <GoogleTag google={google} />
            </span>
            <span className="type-meta text-text-muted">{statusText(google)}</span>
          </div>
          {connected ? (
            <Button variant="secondary" icon={LogOut} onClick={() => setConfirmOpen(true)}>
              Disconnect Google Calendar
            </Button>
          ) : google.status === "not_connected" ? (
            <Button icon={CalendarCheck} onClick={() => void connect()} busy={connecting} busyLabel="Opening Google..." disabled={!google.available}>
              Connect Google Calendar
            </Button>
          ) : null}
        </div>
        {!google.available && google.status === "not_connected" ? (
          <p className="bb-muted type-meta m-0">An admin must set up Google sign-in for Big Brain before anyone can connect. The calendar link above works now.</p>
        ) : null}
        {google.status === "needs_reconnect" ? (
          <Alert tone="attention" title="Sync stopped">
            <span className="flex flex-col items-start gap-2">
              {google.problem}
              <Button size="sm" icon={CalendarCheck} onClick={() => void connect()} busy={connecting} busyLabel="Opening Google..." disabled={!google.available}>
                Connect again
              </Button>
            </span>
          </Alert>
        ) : null}
      </div>

      <ConfirmModal
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          setError(null);
        }}
        icon={LogOut}
        title="Disconnect Google Calendar?"
        confirmLabel="Disconnect Google Calendar"
        danger
        busy={disconnecting}
        busyLabel="Disconnecting..."
        error={error}
        onConfirm={() => void disconnect()}
      >
        Big Brain removes every event it added to your Google calendar and stops syncing. Your own events are not touched.
      </ConfirmModal>
    </Panel>
  );
}

function statusText(google: GoogleCalendarState): string {
  switch (google.status) {
    case "connected":
      return [
        google.email ? `Syncing to ${google.email}.` : "Syncing to your main Google calendar.",
        google.lastSyncedAt ? `Last synced ${formatDateTime(google.lastSyncedAt)}.` : "First sync on its way.",
      ].join(" ");
    case "needs_reconnect":
      return "Google stopped accepting Big Brain's access, so changes are not reaching your calendar.";
    case "disconnecting":
      return "Removing the events Big Brain added to your Google calendar. This takes about a minute.";
    default:
      return "Changes reach your main Google calendar within about a minute. Big Brain only ever changes the events it adds, and Disconnect removes them all.";
  }
}

function GoogleTag({ google }: { google: GoogleCalendarState }) {
  if (google.status === "connected") return <StatusTag tone="done" icon={CircleCheck}>Connected</StatusTag>;
  if (google.status === "needs_reconnect") return <StatusTag status="problem">Needs reconnecting</StatusTag>;
  if (google.status === "disconnecting") return <StatusTag status="pending">Disconnecting</StatusTag>;
  if (!google.available) return <StatusTag tone="neutral" icon={CircleDashed}>Not set up</StatusTag>;
  return <StatusTag tone="neutral" icon={CircleDashed}>Not connected</StatusTag>;
}
