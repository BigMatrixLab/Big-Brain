"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CalendarCheck, Link as LinkIcon } from "lucide-react";
import type { CalendarItemSettings } from "@big-brain/types";
import { LoadingRegion, Panel, SkeletonItem, Switch, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { PageError } from "@/shell/states";
import { CalendarGooglePanel } from "./calendar-google-panel";
import { CalendarLinkPanel } from "./calendar-link-panel";

const ITEMS: Array<{ id: keyof CalendarItemSettings; label: string; description: string }> = [
  { id: "meetings", label: "My meetings", description: "Meetings you organise or are invited to. Cancelled ones show as cancelled." },
  { id: "cardDeadlines", label: "My card deadlines", description: "All-day events on the due dates of cards assigned to you. Done cards drop off." },
  { id: "logbook", label: "Log Book deadline", description: "Every Thursday at 11:59 PM Dhaka time. Not sent if you are exempt from the Log Book." },
  { id: "ledProjects", label: "Deadlines in projects I lead", description: "Due dates of every open card in projects you lead, not only yours." },
];

const GOOGLE_OUTCOME: Record<string, { tone?: "danger"; title: string; description?: string }> = {
  connected: { title: "Google Calendar connected", description: "Your meetings and deadlines appear in Google within about a minute." },
  cancelled: { title: "Google Calendar not connected", description: "You cancelled on Google's screen. Nothing changed." },
  error: { tone: "danger", title: "Could not connect Google Calendar", description: "Google sign-in did not finish. Try again." },
};

export function CalendarSection() {
  const settings = useResource(() => api.calendar.settings(), []);
  const { toast } = useToast();
  const outcome = useSearchParams().get("google");
  const told = useRef(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Back from Google's consent screen: say how it went, once.
  useEffect(() => {
    const message = outcome ? GOOGLE_OUTCOME[outcome] : undefined;
    if (!message || told.current) return;
    told.current = true;
    toast(message);
  }, [outcome, toast]);

  if (settings.status === "loading") {
    return (
      <Panel title="Calendar link" icon={LinkIcon} headingLevel={3}>
        <LoadingRegion label="Loading your calendar settings" className="flex flex-col gap-5 py-2">
          <SkeletonItem />
          <SkeletonItem />
          <SkeletonItem />
        </LoadingRegion>
      </Panel>
    );
  }
  if (settings.status === "error") return <PageError error={settings.error} onRetry={settings.reload} title="Could not load your calendar settings" />;

  const data = settings.data;
  const toggle = async (id: keyof CalendarItemSettings, on: boolean) => {
    const before = data;
    settings.setData((s) => ({ ...s, items: { ...s.items, [id]: on } }));
    setBusyKey(id);
    try {
      settings.setData(await api.calendar.update({ [id]: on }));
    } catch (error) {
      settings.setData(before);
      toast({ tone: "danger", title: "Could not save that change", description: error instanceof Error ? error.message : undefined });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <CalendarLinkPanel link={data.link} onChanged={(link) => settings.setData((s) => ({ ...s, link }))} />
      <Panel title="What syncs" icon={CalendarCheck} headingLevel={3} bodyClassName="p-0">
        <ul className="m-0 flex list-none flex-col p-0">
          {ITEMS.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-4 border-separator px-4 py-3 not-first:border-t">
              <span className="flex min-w-0 flex-col">
                <span className="type-ui font-semibold text-text" id={`calendar-item-${item.id}`}>
                  {item.label}
                </span>
                <span className="type-meta text-text-muted">{item.description}</span>
              </span>
              <Switch
                aria-labelledby={`calendar-item-${item.id}`}
                checked={data.items[item.id]}
                aria-busy={busyKey === item.id || undefined}
                onCheckedChange={(on) => void toggle(item.id, on)}
              />
            </li>
          ))}
        </ul>
        <p className="bb-muted type-meta m-0 border-t border-separator px-4 py-3">
          Changes save at once and apply to the calendar link and to Google sync. Only what you can see in Big Brain is ever sent; nothing from Finance or
          Documents.
        </p>
      </Panel>
      <CalendarGooglePanel google={data.google} onChanged={(next) => settings.setData(next)} />
    </div>
  );
}
