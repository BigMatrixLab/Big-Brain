"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { Columns3, Plus, Trash2 } from "lucide-react";
import type { MeetingActionItem, PersonRef } from "@big-brain/types";
import { ApiError } from "@big-brain/api-client";
import { dhakaDayKey, formatShortDate, formatShortDayKey } from "@big-brain/shared";
import { Avatar, Button, Checkbox, DateField, IconButton, Select, StatusTag, TextField, cx, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { routes } from "@/shared/nav/routes";
import { PersonLink } from "@/shared/people/person-link";
import { isOverdueDay } from "../lib/time";
import { unconverted } from "../lib/make-cards";
import { useMakeCards } from "./use-make-cards";

export interface ActionItemsProps {
  meetingId: string;
  items: MeetingActionItem[];
  /** Receives an updater, so Undo and slow requests never overwrite newer changes. */
  onChange: (update: (items: MeetingActionItem[]) => MeetingActionItem[]) => void;
  /** People who can be assigned: the organiser and invitees. */
  people: PersonRef[];
  /** Add, assign, check off and remove: the organiser, the project's Lead and Admins. */
  canManage: boolean;
  /** The signed-in person, who may check off items assigned to them. */
  viewerId: string;
  /** Make cards from the items: only for a meeting with a project, for people who can add cards there. */
  canMakeCards?: boolean;
}

function dayLabel(day: string): string {
  return formatShortDayKey(day);
}

function DueTag({ item, today }: { item: MeetingActionItem; today: string }) {
  if (!item.dueDate) return null;
  if (item.done) return <span className="bb-muted type-meta">Due {dayLabel(item.dueDate)}</span>;
  if (isOverdueDay(item.dueDate, today)) {
    return (
      <StatusTag status="late" onPanel>
        Late, due {dayLabel(item.dueDate)}
      </StatusTag>
    );
  }
  const tomorrow = dhakaDayKey(Date.parse(`${today}T06:00:00Z`) + 86_400_000);
  if (item.dueDate === today || item.dueDate === tomorrow) {
    return (
      <StatusTag status="due-soon" onPanel>
        Due {item.dueDate === today ? "today" : "tomorrow"}
      </StatusTag>
    );
  }
  return <span className="bb-muted type-meta">Due {dayLabel(item.dueDate)}</span>;
}

function errorText(error: unknown): string {
  return error instanceof ApiError ? error.message : "Try again in a moment.";
}

/**
 * Action items from a meeting: what, who and by when. The organiser (and the
 * project's Lead and Admins) add, assign, check off and remove them, with Undo;
 * assignees check off their own. Everyone who can see the meeting reads them.
 */
export function ActionItems({ meetingId, items, onChange, people, canManage, viewerId, canMakeCards = false }: ActionItemsProps) {
  const { toast } = useToast();
  const cards = useMakeCards(meetingId, onChange);
  const pending = unconverted(items).length;
  const today = dhakaDayKey(Date.now());
  const [text, setText] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [textError, setTextError] = useState<string | undefined>();
  const [adding, setAdding] = useState(false);

  const replace = (next: MeetingActionItem) => onChange((list) => list.map((i) => (i.id === next.id ? next : i)));
  const insertAt = (item: MeetingActionItem, index: number) =>
    onChange((list) => (list.some((i) => i.id === item.id) ? list : [...list.slice(0, index), item, ...list.slice(index)]));

  const toggle = async (item: MeetingActionItem, done: boolean) => {
    replace({ ...item, done });
    try {
      replace(await api.meetings.updateActionItem(meetingId, item.id, { done }));
    } catch (error) {
      replace(item);
      toast({ tone: "danger", title: "Could not update the action item", description: errorText(error) });
    }
  };

  const remove = async (item: MeetingActionItem) => {
    const index = items.findIndex((i) => i.id === item.id);
    onChange((list) => list.filter((i) => i.id !== item.id));
    try {
      await api.meetings.removeActionItem(meetingId, item.id);
      toast({
        title: "Action item removed",
        description: item.text,
        onUndo: () => {
          void api.meetings
            .restoreActionItem(meetingId, item.id)
            .then((restored) => insertAt(restored, index))
            .catch((error: unknown) => toast({ tone: "danger", title: "Could not bring it back", description: errorText(error) }));
        },
      });
    } catch (error) {
      insertAt(item, index);
      toast({ tone: "danger", title: "Could not remove the action item", description: errorText(error) });
    }
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) {
      setTextError("Write what needs doing, for example \"Book the projector\".");
      document.getElementById("action-item-text")?.focus();
      return;
    }
    setAdding(true);
    try {
      const created = await api.meetings.addActionItem(meetingId, { text, assigneeId: assigneeId || null, dueDate: dueDate || null });
      onChange((list) => [...list, created]);
      setText("");
      setDueDate("");
      setTextError(undefined);
      document.getElementById("action-item-text")?.focus();
    } catch (error) {
      toast({ tone: "danger", title: "Could not add the action item", description: errorText(error) });
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {items.length === 0 ? (
        <div className="flex flex-col gap-0.5">
          <p className="m-0 type-ui font-semibold text-text">No action items yet</p>
          <p className="bb-muted m-0 type-meta">
            {canManage ? "Add what needs doing, who does it and by when." : "The organiser adds them during or after the meeting."}
          </p>
        </div>
      ) : (
        <>
          {canMakeCards && pending >= 2 && (
            <div>
              <Button size="sm" variant="secondary" icon={Columns3} busy={cards.busy === "all"} busyLabel="Making cards..." disabled={cards.busy !== null} onClick={() => void cards.makeAll()}>
                Make cards from all
              </Button>
            </div>
          )}
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Action items">
            {items.map((item) => (
              <li key={item.id} className="flex flex-col gap-1.5 border-t border-separator py-2.5 first:border-t-0 first:pt-0 sm:flex-row sm:items-center sm:gap-3">
                <div className="min-w-0 flex-1">
                  <Checkbox
                    label={<span className={cx(item.done && "text-text-muted line-through")}>{item.text}</span>}
                    checked={item.done}
                    disabled={!canManage && item.assignee?.id !== viewerId}
                    onCheckedChange={(checked) => void toggle(item, checked)}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-[26px] sm:pl-0">
                  {item.assignee ? (
                    <span className="inline-flex items-center gap-1.5 type-meta text-text">
                      <Avatar name={item.assignee.name} color={item.assignee.role.color} src={item.assignee.avatarUrl} size="sm" />
                      <PersonLink person={item.assignee} />
                    </span>
                  ) : (
                    <span className="bb-muted type-meta">Not assigned</span>
                  )}
                  <DueTag item={item} today={today} />
                  {item.card ? (
                    <Link className="bb-link type-meta font-semibold" href={routes.board(item.card.projectId, item.card.reference)} aria-label={`Open card ${item.card.reference}`}>
                      {item.card.reference}
                    </Link>
                  ) : (
                    canMakeCards && (
                      <Button size="sm" variant="ghost" icon={Columns3} busy={cards.busy === item.id} busyLabel="Making..." disabled={cards.busy !== null} aria-label={`Make a card from "${item.text}"`} onClick={() => void cards.makeCard(item)}>
                        Make a card
                      </Button>
                    )
                  )}
                  {canManage && <IconButton size="sm" icon={Trash2} label={`Remove "${item.text}"`} tooltip="Remove action item" onClick={() => void remove(item)} />}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {canManage && (
        <form onSubmit={add} noValidate className="flex flex-col gap-3 border-t border-separator pt-4">
          <TextField
            id="action-item-text"
            label="New action item"
            placeholder="Book the projector"
            value={text}
            maxLength={300}
            error={textError}
            onValueChange={(value) => {
              setText(value);
              if (value.trim()) setTextError(undefined);
            }}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Select
              label="Assignee"
              optional
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              options={[{ value: "", label: "Not assigned" }, ...people.map((p) => ({ value: p.id, label: p.name }))]}
            />
            <DateField label="Due date" optional value={dueDate} min={today} onValueChange={setDueDate} />
          </div>
          <div>
            <Button type="submit" icon={Plus} busy={adding} busyLabel="Adding...">
              Add action item
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
