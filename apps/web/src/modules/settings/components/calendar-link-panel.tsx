"use client";

import { useState } from "react";
import { CalendarCheck, ExternalLink, Link as LinkIcon, RotateCcw } from "lucide-react";
import type { CalendarLink, CalendarLinkState } from "@big-brain/types";
import { formatDateTime } from "@big-brain/shared";
import { Alert, Button, Panel, TextField, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { CopyButton } from "@/modules/auth/components/copy-button";
import { ConfirmModal } from "@/modules/people/components/confirm-modal";

/**
 * The calendar link: a private .ics address Google Calendar, Apple Calendar or Outlook
 * subscribes to. The address is shown once, right after it is made; afterwards the
 * panel only says it is on, with Reset link.
 */
export function CalendarLinkPanel({ link, onChanged }: { link: CalendarLinkState; onChanged: (link: CalendarLinkState) => void }) {
  const { toast } = useToast();
  const [fresh, setFresh] = useState<CalendarLink | null>(null);
  const [busy, setBusy] = useState<"google" | "link" | "reset" | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const create = async (kind: "google" | "link" | "reset"): Promise<CalendarLink | null> => {
    setBusy(kind);
    setError(null);
    try {
      const made = await api.calendar.createLink();
      setFresh(made);
      onChanged({ active: true, createdAt: made.createdAt, lastFetchedAt: null });
      return made;
    } catch (e) {
      const message = e instanceof Error ? e.message : "Could not make the link. Try again.";
      if (kind === "reset") setError(message);
      else toast({ tone: "danger", title: "Could not make your calendar link", description: message });
      return null;
    } finally {
      setBusy(null);
    }
  };

  const addToGoogle = async () => {
    // Open the tab during the click, so the browser does not block it, then point it at Google.
    const tab = window.open("about:blank", "_blank");
    const made = await create("google");
    if (made && tab) tab.location.href = made.googleUrl;
    else tab?.close();
  };

  return (
    <Panel title="Calendar link" icon={LinkIcon} headingLevel={3}>
      <div className="flex flex-col gap-4">
        {fresh ? (
          <>
            <Alert tone="attention" title="Copy it now">
              For your safety Big Brain shows this link only once. Anyone with it can see your meetings and deadlines, so keep it private.
            </Alert>
            <TextField label="Your calendar link" value={fresh.url} readOnly onFocus={(e) => e.currentTarget.select()} inputClassName="font-mono" />
            <div className="flex flex-wrap items-start gap-2">
              <a href={fresh.googleUrl} target="_blank" rel="noopener noreferrer" className="bb-btn bb-btn--solid">
                <CalendarCheck className="bb-ico" aria-hidden />
                Add to Google Calendar
                <ExternalLink className="bb-ico" aria-hidden />
              </a>
              <CopyButton text={fresh.url} label="Copy link" size="md" />
            </div>
            <p className="bb-muted type-meta m-0">
              Apple Calendar and Outlook: use Add calendar from URL (or Subscribe) and paste the link. Google refreshes subscribed calendars on its own
              schedule, which can take up to a day.
            </p>
          </>
        ) : link.active ? (
          <div className="flex flex-col gap-1">
            <span className="type-ui font-semibold text-text">Your link is on</span>
            <span className="type-meta text-text-muted">
              Made {link.createdAt ? formatDateTime(link.createdAt) : "earlier"}.{" "}
              {link.lastFetchedAt ? `Last fetched by a calendar ${formatDateTime(link.lastFetchedAt)}.` : "No calendar has fetched it yet."}
            </span>
            <span className="type-meta text-text-muted">
              For your safety the link is shown only when it is made. To add it to another calendar, reset it and use the new one.
            </span>
          </div>
        ) : (
          <p className="bb-muted m-0">
            Your meetings and deadlines in Google Calendar, Apple Calendar or Outlook, through a private link. No Google sign-in needed. Updates reach
            Google on its own schedule, which can take up to a day.
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          {!link.active && !fresh ? (
            <>
              <Button variant="solid" icon={CalendarCheck} onClick={() => void addToGoogle()} busy={busy === "google"} busyLabel="Making your link...">
                Add to Google Calendar
              </Button>
              <Button variant="secondary" icon={LinkIcon} onClick={() => void create("link")} busy={busy === "link"} busyLabel="Making your link...">
                Get calendar link
              </Button>
            </>
          ) : (
            <Button variant="secondary" icon={RotateCcw} onClick={() => setConfirmOpen(true)}>
              Reset link
            </Button>
          )}
        </div>
      </div>

      <ConfirmModal
        open={confirmOpen}
        onClose={() => {
          setConfirmOpen(false);
          setError(null);
        }}
        icon={RotateCcw}
        title="Reset your calendar link?"
        confirmLabel="Reset link"
        busy={busy === "reset"}
        busyLabel="Resetting..."
        error={error}
        onConfirm={async () => {
          if (!(await create("reset"))) return;
          setConfirmOpen(false);
          toast({ title: "New calendar link made", description: "The old link stopped working. Add the new one to your calendars." });
        }}
      >
        The current link stops working at once, and calendars that use it stop updating. You then add the new link to them.
      </ConfirmModal>
    </Panel>
  );
}
