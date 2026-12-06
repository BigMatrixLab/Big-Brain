"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, BellOff, CircleCheck, Info, Lock, Minus, Smartphone } from "lucide-react";
import type { NotificationChannel, NotificationPrefCell, NotificationPrefRow } from "@big-brain/types";
import { Alert, Button, LoadingRegion, Panel, SkeletonItem, StatusTag, Switch, Table, Tooltip, cx, useToast, type TableColumn } from "@big-brain/ui";
import { ActivityEmailSection } from "./activity-email-section";
import { LevelMeter } from "./level-meter";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { pushSupport, subscribeToPush, type PushSupport } from "@/shared/pwa/push";
import { PageError } from "@/shell/states";

// Each channel keeps one chart colour, so its meter and its column read together.
const CHANNELS: Array<{ id: NotificationChannel; label: string; tone: string }> = [
  { id: "inApp", label: "In-app", tone: "var(--chart-1)" },
  { id: "email", label: "Email", tone: "var(--chart-2)" },
  { id: "push", label: "Push", tone: "var(--chart-4)" },
];

export function NotificationsSection() {
  const { can } = useViewer();
  return (
    <div className="flex flex-col gap-5">
      <DevicePush />
      <Preferences />
      {can("superadmin") ? <ActivityEmailSection /> : null}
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
            ? "Notifications are blocked for Big-Matrix Ops. Allow them in your browser's site settings, then try again."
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
          {/* A stamp like the Log Book's: a tile, "Push on this device" over its state. */}
          <div className="flex min-w-0 flex-1 basis-60 flex-col gap-2">
            <span className={cx("bb-logstamp", state === "on" ? undefined : state === "needs-install" ? "is-late" : "is-open")}>
              <span className="bb-logstamp__mark" aria-hidden>
                {state === "on" ? <Bell className="bb-ico" aria-hidden /> : state === "checking" ? <Smartphone className="bb-ico" aria-hidden /> : <BellOff className="bb-ico" aria-hidden />}
              </span>
              <span className="bb-logstamp__read">
                <span className="bb-logstamp__label">Push on this device</span>
                <span className="bb-logstamp__value">{deviceWord(state)}</span>
              </span>
              <DeviceTag state={state} />
            </span>
            <span className="bb-note">{deviceText(state)}</span>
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
      return "Checking this browser...";
    case "on":
      return "Alerts reach this browser";
    case "supported":
      return "Works even when the app is closed";
    case "needs-install":
      return "On iPhone, add the app to your Home Screen first";
    default:
      return "Not on this browser. In-app and email still reach you";
  }
}

function deviceWord(state: DeviceState): string {
  switch (state) {
    case "checking":
      return "Checking...";
    case "on":
      return "Receiving";
    case "supported":
      return "Not turned on";
    case "needs-install":
      return "Install first";
    default:
      return "Not available";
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
      cell: (row) => <EventName row={row} />,
    },
    ...CHANNELS.map((channel) => ({ id: channel.id, header: channel.label, width: "112px", cell: (row: NotificationPrefRow) => cell(row, channel, false) })),
  ];

  const onCount = prefs.data.reduce((sum, row) => sum + CHANNELS.filter((c) => row[c.id].state === "on" || row[c.id].state === "always").length, 0);

  return (
    <Panel title="What reaches you" icon={Bell} headingLevel={3} bodyClassName="p-0" meta={`${onCount} on`} className="bb-prefspanel">
      {/* Each channel as a meter: one cell per event it can carry, lit when it is on. */}
      <div className="bb-levelmeters border-b border-separator p-4">
        {CHANNELS.map((channel) => {
          const open = prefs.data.filter((r) => r[channel.id].state !== "unavailable");
          const on = open.filter((r) => r[channel.id].state !== "off").length;
          return (
            <LevelMeter
              key={channel.id}
              label={channel.label}
              value={on}
              unit={`of ${open.length} on`}
              filled={on}
              total={open.length}
              tone={channel.tone}
              meterLabel={`${channel.label}: ${on} of ${open.length} events on`}
            />
          );
        })}
      </div>
      <div className="hidden md:block">
        <Table caption="Notification settings by event and channel" columns={columns} rows={prefs.data} getRowId={(r) => r.event} className="[&_.bb-tablewrap]:rounded-none [&_.bb-tablewrap]:border-0" />
      </div>
      <ul className="m-0 flex list-none flex-col p-0 md:hidden">
        {prefs.data.map((row) => (
          <li key={row.event} className="flex flex-col gap-2 border-separator px-4 py-3 not-first:border-t">
            <EventName row={row} />
            <span className="flex flex-wrap gap-x-5 gap-y-2">{CHANNELS.map((channel) => <span key={channel.id}>{cell(row, channel, true)}</span>)}</span>
          </li>
        ))}
      </ul>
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
    // Not sent on this channel: a quiet dash, the words for screen readers.
    return (
      <span className="bb-prefna inline-flex items-center gap-1.5">
        {withLabel ? <span className="type-meta text-text-muted" aria-hidden>{channel.label}</span> : null}
        <Minus className="bb-ico" aria-hidden />
        <span className="bb-sr">{`${channel.label} not sent for ${row.label}`}</span>
      </span>
    );
  }
  const always = value.state === "always";
  const toggle = (
    <span className="inline-flex items-center gap-1">
      <Switch
        label={withLabel ? channel.label : undefined}
        aria-label={`${channel.label} for ${row.label}${always ? `, always on: ${value.note ?? ""}` : ""}`}
        checked={always || value.state === "on"}
        disabled={always}
        aria-busy={busy || undefined}
        onCheckedChange={onToggle}
      />
      {always ? <Lock className="bb-ico bb-prefnote" aria-hidden /> : null}
    </span>
  );
  // Always on: a lock beside the switch, and why in a tooltip ("Shown at sign-in").
  return always && value.note ? <Tooltip content={`Always on: ${value.note}`} describe={false}>{toggle}</Tooltip> : toggle;
}

/** The event's name; what it covers is one tap away, in a tooltip on the info button. */
function EventName({ row }: { row: NotificationPrefRow }) {
  return (
    <span className="flex min-w-40 items-center gap-1">
      <span className="type-ui font-semibold text-text">{row.label}</span>
      <Tooltip content={row.description} describe={false}>
        <button type="button" className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm bb-prefinfo" aria-label={`About ${row.label}: ${row.description}`}>
          <Info className="bb-ico" aria-hidden />
        </button>
      </Tooltip>
    </span>
  );
}
