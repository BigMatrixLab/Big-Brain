"use client";

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { AlarmClock, Calendar, Check, CircleCheck, Clock, Tag, UserPlus } from "lucide-react";
import type { Board, CardDetail, CardUpdateInput } from "@big-brain/types";
import { formatTime } from "@big-brain/shared";
import { Avatar, Button, Chip, cx, DateField, dueStatus, Menu, Note, Select, StatusTag } from "@big-brain/ui";
import { dueOnToIso } from "../lib/board";
import { PRIORITIES } from "../lib/priority";
import { PriorityDot } from "./priority-dot";
import { PersonLink } from "@/shared/people/person-link";
import { AiImproveButton } from "@/shared/ai/ai-improve-button";
import { LazyRichEditor } from "@/shared/rich-editor/rich-editor.lazy";
import type { RichEditorApi } from "@/shared/rich-editor/rich-editor";
import { LazyMarkdownView } from "@/shared/markdown/markdown-view.lazy";

export type SaveCard = (input: CardUpdateInput) => Promise<CardDetail>;

/** Inline title: looks like a heading, edits in place. Enter or leaving saves; Escape puts it back. */
export function CardTitle({ card, onSave }: { card: CardDetail; onSave: SaveCard }) {
  const [value, setValue] = useState(card.title);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => setValue(card.title), [card.title]);

  // Grow with the text.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);

  if (!card.permissions.canEdit || card.archivedAt) {
    return <h3 className="bb-section m-0 text-[20px] leading-7">{card.title}</h3>;
  }

  const commit = async () => {
    const next = value.trim().replace(/\s+/g, " ");
    if (next === card.title) {
      setValue(card.title);
      return;
    }
    if (!next) {
      setError("Type a title for the card.");
      return;
    }
    try {
      await onSave({ title: next });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Title not saved. Try again.");
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === "Escape" && value !== card.title) {
      // Undo the edit first; a second Escape closes the sheet.
      event.stopPropagation();
      setValue(card.title);
      setError(null);
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <textarea
        ref={ref}
        rows={1}
        aria-label="Card title"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "card-title-error" : undefined}
        className={cx(
          "bb-section -mx-2 w-[calc(100%+16px)] resize-none overflow-hidden rounded-control border border-transparent bg-transparent px-2 py-1 text-[20px] leading-7 text-text outline-none",
          "hover:border-separator focus:border-control-border focus-visible:shadow-focus",
          error && "border-danger",
        )}
        value={value}
        maxLength={200}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => void commit()}
        onKeyDown={onKeyDown}
      />
      {error ? (
        <span id="card-title-error" className="bb-field__error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

export function LaneField({ card, board, onMove }: { card: CardDetail; board: Board; onMove: (laneId: string) => void }) {
  const editable = card.permissions.canEdit && !card.archivedAt;
  return (
    <Select
      label="Lane"
      value={card.laneId}
      disabled={!editable}
      options={board.lanes.map((l) => ({ value: l.id, label: l.name }))}
      onChange={(e) => onMove(e.target.value)}
    />
  );
}

function FieldLabel({ id, children }: { id: string; children: string }) {
  return (
    <span id={id} className="bb-label">
      {children}
    </span>
  );
}

/** `hiddenIds`: deactivated people the picker does not offer (unless already on the card, so they can be removed). */
export function AssigneesField({ card, board, onSave, hiddenIds }: { card: CardDetail; board: Board; onSave: SaveCard; hiddenIds?: ReadonlySet<string> }) {
  const editable = card.permissions.canEdit && !card.archivedAt;
  const ids = card.assignees.map((a) => a.id);
  const toggle = (id: string) => void onSave({ assigneeIds: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] }).catch(() => undefined);
  const members = board.project.members.filter((m) => !hiddenIds?.has(m.person.id) || ids.includes(m.person.id)).sort((a, b) => a.person.name.localeCompare(b.person.name));
  return (
    <div className="flex flex-col gap-2" role="group" aria-labelledby="card-assignees-label">
      <FieldLabel id="card-assignees-label">Assignees</FieldLabel>
      <div className="flex flex-wrap items-center gap-2">
        {card.assignees.length === 0 ? <span className="bb-muted text-[14px]">Nobody yet</span> : null}
        {card.assignees.map((p) => (
          <span key={p.id} className="inline-flex items-center gap-1.5 text-[14px]">
            <Avatar name={p.name} color={p.role.color} src={p.avatarUrl} size="sm" />
            <PersonLink person={p} colored />
          </span>
        ))}
        {editable ? (
          <Menu
            label="Assign people"
            searchPlaceholder="Search members"
            emptyText="No member matches"
            items={members.map((m) => ({
              id: m.person.id,
              kind: "checkbox" as const,
              label: m.person.name,
              description: m.person.role.name,
              leading: <Avatar name={m.person.name} src={m.person.avatarUrl} color={m.person.role.color} size="sm" />,
              checked: ids.includes(m.person.id),
              onSelect: () => toggle(m.person.id),
            }))}
            trigger={
              <Button size="sm" variant="ghost" icon={UserPlus} aria-label={card.assignees.length ? "Change assignees" : "Assign people"}>
                {card.assignees.length ? "Change" : "Assign"}
              </Button>
            }
          />
        ) : null}
      </div>
    </div>
  );
}

export function LabelsField({ card, board, onSave }: { card: CardDetail; board: Board; onSave: SaveCard }) {
  const editable = card.permissions.canEdit && !card.archivedAt;
  const ids = card.labels.map((l) => l.id);
  const toggle = (id: string) => void onSave({ labelIds: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] }).catch(() => undefined);
  return (
    <div className="flex flex-col gap-2" role="group" aria-labelledby="card-labels-label">
      <FieldLabel id="card-labels-label">Labels</FieldLabel>
      <div className="flex flex-wrap items-center gap-1.5">
        {card.labels.length === 0 ? <span className="bb-muted text-[14px]">No labels</span> : null}
        {card.labels.map((l) => (
          <Chip key={l.id} label={l.name} swatch={l.color} onRemove={editable ? () => toggle(l.id) : undefined} removeLabel={`Remove label ${l.name}`} />
        ))}
        {editable && board.labels.length > 0 ? (
          <Menu
            label="Labels"
            items={board.labels.map((l) => ({
              id: l.id,
              kind: "checkbox" as const,
              label: l.name,
              leading: <span className="bb-chip__swatch" style={{ "--chip": l.color } as CSSProperties} aria-hidden />,
              checked: ids.includes(l.id),
              onSelect: () => toggle(l.id),
            }))}
            trigger={
              <Button size="sm" variant="ghost" icon={Tag} aria-label={card.labels.length ? "Change labels" : "Add a label"}>
                {card.labels.length ? "Change" : "Add label"}
              </Button>
            }
          />
        ) : null}
      </div>
    </div>
  );
}

export function PriorityField({ card, onSave }: { card: CardDetail; onSave: SaveCard }) {
  const editable = card.permissions.canEdit && !card.archivedAt;
  return (
    <div className="flex flex-col gap-2" role="radiogroup" aria-labelledby="card-priority-label">
      <FieldLabel id="card-priority-label">Priority</FieldLabel>
      <div className="flex flex-wrap items-center gap-1.5">
        {PRIORITIES.map((p) => {
          const on = card.priority === p.value;
          return (
            <button
              key={p.value}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={!editable}
              title={p.hint}
              className={`bb-btn bb-btn--sm ${on ? "bb-btn--secondary" : "bb-btn--ghost"} inline-flex items-center gap-1.5`}
              onClick={() => void onSave({ priority: p.value }).catch(() => undefined)}
            >
              <PriorityDot priority={p.value} />
              {p.label}
              {on ? <Check className="bb-ico" aria-hidden /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Start and due dates. Saves a moment after the date is complete, or right away for quick picks. */
export function DatesFields({ card, onSave }: { card: CardDetail; onSave: SaveCard }) {
  const editable = card.permissions.canEdit && !card.archivedAt;
  const [start, setStart] = useState(card.startOn ?? "");
  const [due, setDue] = useState(card.dueOn ?? "");
  const [error, setError] = useState<{ field: "startOn" | "dueOn"; message: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => setStart(card.startOn ?? ""), [card.startOn]);
  useEffect(() => setDue(card.dueOn ?? ""), [card.dueOn]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const schedule = (field: "startOn" | "dueOn", value: string) => {
    window.clearTimeout(timer.current);
    if (value !== "" && (!DAY_RE.test(value) || value < "2000-01-01")) return;
    timer.current = window.setTimeout(() => {
      const current = field === "startOn" ? card.startOn : card.dueOn;
      if ((current ?? "") === value) return;
      onSave({ [field]: value || null })
        .then(() => setError(null))
        .catch((err: unknown) => setError({ field, message: err instanceof Error ? err.message : "Date not saved. Try again." }));
    }, 500);
  };

  const status = card.dueOn ? dueStatus(dueOnToIso(card.dueOn), { done: card.done }) : null;

  return (
    <>
      <DateField
        label="Start date"
        optional
        value={start}
        disabled={!editable}
        clearable
        max={due || undefined}
        error={error?.field === "startOn" ? error.message : undefined}
        onValueChange={(v) => {
          setStart(v);
          schedule("startOn", v);
        }}
      />
      <DateField
        label="Due date"
        optional
        value={due}
        disabled={!editable}
        clearable
        quickPicks
        min={start || undefined}
        error={error?.field === "dueOn" ? error.message : undefined}
        labelAction={status ? <DueTag state={status.state} text={status.text} /> : undefined}
        onValueChange={(v) => {
          setDue(v);
          schedule("dueOn", v);
        }}
      />
    </>
  );
}

const DUE_TAG = {
  overdue: { tone: "red", icon: AlarmClock },
  "due-soon": { tone: "amber", icon: Clock },
  done: { tone: "done", icon: CircleCheck },
  upcoming: { tone: "neutral", icon: Calendar },
} as const;

/** Due state in words with its icon, so colour is never the only signal. */
export function DueTag({ state, text }: { state: keyof typeof DUE_TAG; text: string }) {
  const look = DUE_TAG[state];
  return (
    <StatusTag tone={look.tone} icon={look.icon}>
      {text}
    </StatusTag>
  );
}

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; at: number } | { kind: "error"; message: string };

/** Description with auto-save: a second after typing stops, and when leaving the field. Text is never lost on failure. */
export function DescriptionField({ card, onSave }: { card: CardDetail; onSave: SaveCard }) {
  const editable = card.permissions.canEdit && !card.archivedAt;
  const [value, setValue] = useState(card.description);
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const editorApi = useRef<RichEditorApi | null>(null);
  /** The writing helper is rewriting the text: the editor waits. */
  const [working, setWorking] = useState(false);
  const saved = useRef(card.description);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const save = async () => {
    window.clearTimeout(timer.current);
    const text = latest.current;
    if (text === saved.current) return;
    setState({ kind: "saving" });
    try {
      await onSave({ description: text });
      saved.current = text;
      setState({ kind: "saved", at: Date.now() });
    } catch (err) {
      setState({ kind: "error", message: err instanceof Error ? `${err.message} Your text is kept here.` : "Not saved. Your text is kept here." });
    }
  };

  const change = (v: string) => {
    setValue(v);
    if (state.kind === "error") setState({ kind: "idle" });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save(), 1000);
  };

  if (!editable) {
    return (
      <div className="flex flex-col gap-2">
        <span className="bb-label">Description</span>
        {card.description ? (
          <LazyMarkdownView source={card.description} />
        ) : (
          <Note size="small">No description.</Note>
        )}
      </div>
    );
  }

  return (
    <div
      className="flex flex-col gap-2"
      onBlur={(e) => {
        // Leaving the whole field (not moving inside it, e.g. to the toolbar) saves at once.
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) void save();
      }}
    >
      <span className="bb-label">Description</span>
      {/* It reads as the finished text while you type, like the chat box. Markdown stays the saved format. */}
      <LazyRichEditor
        label="Description"
        placeholder="Add details, links and what done looks like"
        initialMarkdown={card.description}
        resetKey={card.id}
        readOnly={working}
        onChange={change}
        onReady={(api) => {
          editorApi.current = api;
        }}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AiImproveButton
          getText={() => editorApi.current?.getMarkdown() ?? latest.current}
          apply={(text) => {
            editorApi.current?.setMarkdown(text);
            change(text);
          }}
          onBusyChange={setWorking}
        />
        <span className="type-meta text-text-muted" aria-live="polite">
          {state.kind === "saving" ? "Saving..." : state.kind === "saved" ? `Saved ${formatTime(state.at)}` : null}
        </span>
      </div>
      {state.kind === "error" ? (
        <p className="bb-field__error m-0" role="alert">
          {state.message}
        </p>
      ) : null}
    </div>
  );
}
