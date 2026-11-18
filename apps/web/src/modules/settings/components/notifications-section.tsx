"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, BellOff, CircleCheck, Smartphone } from "lucide-react";
import type { NotificationChannel, NotificationPrefCell, NotificationPrefRow } from "@big-brain/types";
import { Alert, Button, LoadingRegion, Panel, SkeletonItem, StatusTag, Switch, Table, useToast, type TableColumn } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { pushSupport, subscribeToPush, type PushSupport } from "@/shared/pwa/push";
import { PageError } from "@/shell/states";

const CHANNELS: Array<{ id: NotificationChannel; label: string }> = [
  { id: "inApp", label: "In-app" },
  { id: "email", label: "Email" },
  { id: "push", label: "Push" },
];

export function NotificationsSection() {
  return (
    <div className="flex flex-col gap-5">
      <DevicePush />
      <Preferences />
    </div>
  );
}

// ---------- This device ----------

type DeviceState = PushSupport | "checking" | "on";

function DevicePush() {
  const { toast } = useToast();
  const [state, setState] = useState<DeviceState>("checking");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Only the browser knows; the static HTML renders "checking" first.
  useEffect(() => {
    const support = pushSupport();
    const granted = support === "supported" && Notification.permission === "granted";
    setState(granted ? "on" : support);
  }, []);

  const enable = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const subscription = await subscribeToPush();
      if (!subscription) {
        const blocked = typeof Notification !== "undefined" && Notification.permission === "denied";
        setProblem(
          blocked
            ? "Notifications are blocked for Big Brain. Allow them in your browser's site settings, then try again."
            : "This browser did not turn on notifications. Try again, or use another browser.",
        );
        return;
      }
      await api.people.registerPushSubscription(subscription);
      setState("on");
      toast({ title: "Push is on for this device" });
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not turn on push. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="This device" icon={Smartphone} headingLevel={3}>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
            <span className="flex flex-wrap items-center gap-2">
              <span className="type-ui font-semibold text-text">Push notifications</span>
              <DeviceTag state={state} />
            </span>
            <span className="type-meta text-text-muted">{deviceText(state)}</span>
          </div>
          {state === "supported" ? (
            <Button icon={Bell} onClick={() => void enable()} busy={busy} busyLabel="Asking the browser...">
              Enable on this device
            </Button>
          ) : null}
          {state === "needs-install" ? (
            <Link href={routes.installGuide} className="bb-btn">
              <Smartphone className="bb-ico" aria-hidden />
              Add to Home Screen
            </Link>
          ) : null}
        </div>
        {problem ? (
          <Alert tone="attention" title="Push is not on yet">
            {problem}
          </Alert>
        ) : null}
      </div>
    </Panel>
  );
}

function deviceText(state: DeviceState): string {
  switch (state) {
    case "checking":
      return "Checking what this browser supports...";
    case "on":
      return "Big Brain can send push notifications to this browser.";
    case "supported":
      return "This browser can show notifications even when Big Brain is closed.";
    case "needs-install":
      return "On iPhone, push works after you add Big Brain to your Home Screen.";
    default:
      return "This browser cannot show push notifications. In-app and email still reach you.";
  }
}

function DeviceTag({ state }: { state: DeviceState }) {
  if (state === "on") return <StatusTag tone="done" icon={CircleCheck}>On</StatusTag>;
  if (state === "unsupported") return <StatusTag tone="neutral" icon={BellOff}>Not supported</StatusTag>;
  if (state === "needs-install") return <StatusTag status="pending">Needs install</StatusTag>;
  if (state === "supported") return <StatusTag tone="neutral" icon={BellOff}>Off</StatusTag>;
  return null;
}

// ---------- Preferences ----------

function Preferences() {
  const prefs = useResource(() => api.people.notificationPrefs(), []);
  const { toast } = useToast();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  if (prefs.status === "loading") {
    return (
      <Panel title="What reaches you" icon={Bell} headingLevel={3}>
        <LoadingRegion label="Loading notification settings" className="flex flex-col gap-5 py-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <SkeletonItem key={i} />
          ))}
        </LoadingRegion>
      </Panel>
    );
  }
  if (prefs.status === "error") return <PageError error={prefs.error} onRetry={prefs.reload} title="Could not load your notification settings" />;

  const toggle = async (row: NotificationPrefRow, channel: NotificationChannel, enabled: boolean) => {
    const key = `${row.event}:${channel}`;
    const before = prefs.data;
    // Show the change at once; put it back if the save fails.
    prefs.setData((rows) => rows.map((r) => (r.event === row.event ? { ...r, [channel]: { state: enabled ? "on" : "off" } } : r)));
    setBusyKey(key);
    try {
      prefs.setData(await api.people.setNotificationPrefs([{ event: row.event, channel, enabled }]));
    } catch (error) {
      prefs.setData(before);
      toast({ tone: "danger", title: "Could not save that change", description: error instanceof Error ? error.message : undefined });
    } finally {
      setBusyKey(null);
    }
  };

  const cell = (row: NotificationPrefRow, channel: (typeof CHANNELS)[number], withLabel: boolean) => (
    <PrefCell row={row} channel={channel} withLabel={withLabel} busy={busyKey === `${row.event}:${channel.id}`} onToggle={(on) => void toggle(row, channel.id, on)} />
  );

  const columns: TableColumn<NotificationPrefRow>[] = [
    {
      id: "event",
      header: "Event",
      cell: (row) => (
        <span className="flex min-w-48 flex-col">
          <span className="type-ui font-semibold text-text">{row.label}</span>
          <span className="type-meta text-text-muted">{row.description}</span>
        </span>
      ),
    },
    ...CHANNELS.map((channel) => ({ id: channel.id, header: channel.label, align: "center" as const, width: "112px", cell: (row: NotificationPrefRow) => cell(row, channel, false) })),
  ];

  return (
    <Panel title="What reaches you" icon={Bell} headingLevel={3} bodyClassName="p-0">
      <div className="hidden md:block">
        <Table caption="Notification settings by event and channel" columns={columns} rows={prefs.data} getRowId={(r) => r.event} className="[&_.bb-tablewrap]:rounded-none [&_.bb-tablewrap]:border-0" />
      </div>
      <ul className="m-0 flex list-none flex-col p-0 md:hidden">
        {prefs.data.map((row) => (
          <li key={row.event} className="flex flex-col gap-2 border-separator px-4 py-3 not-first:border-t">
            <span className="flex flex-col">
              <span className="type-ui font-semibold text-text">{row.label}</span>
              <span className="type-meta text-text-muted">{row.description}</span>
            </span>
            <span className="flex flex-wrap gap-x-5 gap-y-2">{CHANNELS.map((channel) => <span key={channel.id}>{cell(row, channel, true)}</span>)}</span>
          </li>
        ))}
      </ul>
      <p className="bb-muted type-meta m-0 border-t border-separator px-4 py-3">
        Changes save at once. Push goes to every device where you turned it on. Account emails, such as invites and password resets, always arrive.
      </p>
    </Panel>
  );
}

function PrefCell({
  row,
  channel,
  withLabel,
  busy,
  onToggle,
}: {
  row: NotificationPrefRow;
  channel: (typeof CHANNELS)[number];
  withLabel: boolean;
  busy: boolean;
  onToggle: (on: boolean) => void;
}) {
  const value: NotificationPrefCell = row[channel.id];
  if (value.state === "unavailable") {
    return (
      <span className="type-meta inline-flex items-center gap-1 text-text-muted">
        {withLabel ? `${channel.label}: ` : ""}
        <span aria-hidden={!withLabel}>Not sent</span>
        {!withLabel ? <span className="bb-sr">{`${channel.label} not sent for ${row.label}`}</span> : null}
      </span>
    );
  }
  const always = value.state === "always";
  return (
    <span className="inline-flex flex-col items-center gap-0.5">
      <Switch
        label={withLabel ? channel.label : undefined}
        aria-label={`${channel.label} for ${row.label}${always ? `, always on: ${value.note ?? ""}` : ""}`}
        checked={always || value.state === "on"}
        disabled={always}
        aria-busy={busy || undefined}
        onCheckedChange={onToggle}
      />
      {always && value.note ? <span className="type-meta text-text-muted">{value.note}</span> : null}
    </span>
  );
}
