"use client";

import { ListChecks, Mail, TriangleAlert } from "lucide-react";
import type { ActivityEmailModeValue } from "@big-brain/types";
import { Banner, Button, LoadingRegion, Menu, Panel, SelectControl, SkeletonItem, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { PageError } from "@/shell/states";
import { MODE_OPTIONS, applyChanges, budgetLine, changesForGroup, groupRows, modeName, revertChanges, type ActivityGroupRows, type EventChange } from "../lib/activity-email";

/**
 * Settings > Notifications, "Activity emails" (Superadmin): one choice per app event, saved as you
 * change it. Shown only to Superadmins; the API refuses everyone else.
 */
export function ActivityEmailSection() {
  const settings = useResource(() => api.activityEmail.settings(), []);
  const { toast } = useToast();

  if (settings.status === "loading") {
    return (
      <Panel title="Activity emails" icon={Mail} headingLevel={3}>
        <LoadingRegion label="Loading activity email settings" className="flex flex-col gap-5 py-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <SkeletonItem key={i} />
          ))}
        </LoadingRegion>
      </Panel>
    );
  }
  if (settings.status === "error") return <PageError error={settings.error} onRetry={settings.reload} title="Could not load your activity email settings" />;

  const { budget } = settings.data;

  // Show the change at once; put those events back if the save fails.
  const save = async (changes: EventChange[]) => {
    if (changes.length === 0) return;
    const before = settings.data;
    settings.setData((current) => applyChanges(current, changes));
    try {
      const saved = await api.activityEmail.update({ changes });
      settings.setData((current) => ({ ...current, budget: saved.budget }));
    } catch (error) {
      settings.setData((current) => applyChanges(current, revertChanges(before, changes)));
      toast({ tone: "danger", title: "Could not save that change", description: error instanceof Error ? error.message : undefined });
    }
  };

  return (
    <Panel title="Activity emails" icon={Mail} headingLevel={3}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <p className="type-ui m-0 text-text">Get an email for actions across the app. Chat messages are never included.</p>
          <p className="type-meta m-0 text-text-muted" data-testid="activity-email-budget">
            {budgetLine(budget)}
          </p>
        </div>
        {budget.instantPaused ? (
          <Banner tone="attention" icon={TriangleAlert}>
            <strong>Daily email limit nearly reached.</strong> Instant emails go into the hourly digest until midnight Dhaka time.
          </Banner>
        ) : null}
        {groupRows(settings.data).map((group) => (
          <GroupRows key={group.id} group={group} onSave={(changes) => void save(changes)} />
        ))}
      </div>
    </Panel>
  );
}

function GroupRows({ group, onSave }: { group: ActivityGroupRows; onSave: (changes: EventChange[]) => void }) {
  const headingId = `activity-group-${group.id}`;
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-separator pb-2">
        <h4 id={headingId} className="bb-label m-0">
          {group.label}
        </h4>
        <Menu
          label={`Set all ${group.label} emails to`}
          align="end"
          items={MODE_OPTIONS.map((option) => ({
            id: option.value,
            kind: "radio" as const,
            label: modeName(option.value),
            checked: group.rows.every((row) => row.mode === option.value),
            onSelect: () => onSave(changesForGroup(group, option.value)),
          }))}
          trigger={
            <Button size="sm" variant="secondary" icon={ListChecks} menu aria-label={`Set all ${group.label} emails to`}>
              Set all to...
            </Button>
          }
        />
      </div>
      <ul className="m-0 flex list-none flex-col p-0">
        {group.rows.map((row) => (
          <li key={row.event} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-2 not-first:border-t not-first:border-separator">
            <span className="type-ui min-w-0 basis-48 flex-1 text-text">{row.label}</span>
            <SelectControl
              className="w-full sm:w-56"
              aria-label={`Email for ${row.label}`}
              value={row.mode}
              options={MODE_OPTIONS}
              onChange={(e) => onSave([{ event: row.event, mode: e.target.value as ActivityEmailModeValue }])}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
