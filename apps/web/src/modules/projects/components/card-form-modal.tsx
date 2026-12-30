"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Archive, ListTodo, Pencil, Tag, UserPlus, X, type LucideIcon } from "lucide-react";
import type { Board, CardDetail, CardPriority, CardSummary } from "@big-brain/types";
import { dhakaDayKey } from "@big-brain/shared";
import { Alert, Avatar, Button, Chip, DateField, IconButton, Menu, Modal, Note, RoleName, SegmentedControl, Select, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { AiImproveButton } from "@/shared/ai/ai-improve-button";
import { droppedImages, pastedImages } from "@/shared/files/images";
import { useViewer } from "@/shared/session/viewer";
import { LeaveWarning } from "@/shared/leave/leave-warning";
import { useLeaveWarnings } from "@/shared/leave/use-leave-warnings";
import { LazyRichEditor } from "@/shared/rich-editor/rich-editor.lazy";
import type { RichEditorApi } from "@/shared/rich-editor/rich-editor";
import { CARD_TITLE_MAX, cardCreateInput, cardDraft, cardUpdateInput, isEmptyUpdate, validateCardDraft, type CardDraft, type CardDraftErrors } from "../lib/card-form";
import { PRIORITIES } from "../lib/priority";
import { CardImagePicker, useCardImages } from "./card-image-picker";
import { PriorityDot } from "./priority-dot";

export interface CardFormModalProps {
  open: boolean;
  board: Board;
  /** Edit this card; null adds a new one. */
  card: CardDetail | null;
  /** The lane a new card goes in (the lane whose Add card was pressed). Defaults to the first open lane. */
  laneId?: string;
  onClose: () => void;
  /**
   * After saving. `problem` is set when a new card was added but its other details could not be saved:
   * the card exists with its title, and the page should say so.
   */
  onSaved: (card: CardSummary | CardDetail, mode: "added" | "updated", problem?: string) => void;
  /** Moves the card to the end of a lane; false when it failed (the board says why). */
  onMove: (cardId: string, laneId: string) => Promise<boolean>;
  onArchive: (card: CardDetail) => void;
}

/**
 * Add a card or edit one, every field in one form, like the Fund tracker's call form: title, lane, priority, labels,
 * assignees, start and due dates, and the description. Checklist, files and comments stay in the card sheet.
 */
export function CardFormModal({ open, board, card, laneId, onClose, onSaved, onMove, onArchive }: CardFormModalProps) {
  const today = dhakaDayKey(Date.now());
  const [draft, setDraft] = useState<CardDraft>(() => cardDraft(board, card, laneId));
  const [errors, setErrors] = useState<CardDraftErrors>({});
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  /** Bumped on every opening, so the description editor starts from the card's text again. */
  const [formKey, setFormKey] = useState(0);
  const editorApi = useRef<RichEditorApi | null>(null);
  const [improving, setImproving] = useState(false);
  // Only for a new card: once a card exists, its sheet uploads and shows its files.
  const pictures = useCardImages();

  useEffect(() => {
    if (!open) return;
    setDraft(cardDraft(board, card, laneId));
    setErrors({});
    setSaveError(null);
    setBusy(false);
    setFormKey((k) => k + 1);
    pictures.clear();
    // Only a new opening resets the form; board updates while it is open must not wipe what was typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, card, laneId]);

  // Assigned by someone else: they ask for relief on the card instead of taking themselves off.
  const { viewer } = useViewer();
  const boundId = card?.relief.applies ? viewer.id : null;

  const members = useMemo(() => [...board.project.members].sort((a, b) => a.person.name.localeCompare(b.person.name)), [board.project.members]);
  const chosen = members.filter((m) => draft.assigneeIds.includes(m.person.id)).map((m) => m.person);
  // Warn when an assignee is on leave on the due day; asking about every member also tells the picker who is deactivated.
  const leave = useLeaveWarnings({ people: chosen, day: draft.dueOn || null, alsoCheck: members.map((m) => m.person.id), enabled: open });

  const update = (patch: Partial<CardDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    // Errors already shown clear as soon as they are fixed; new ones wait for leaving the field or saving.
    const fresh = validateCardDraft(next);
    setErrors((current) => {
      const out: CardDraftErrors = {};
      for (const key of Object.keys(current) as (keyof CardDraftErrors)[]) if (fresh[key]) out[key] = fresh[key];
      return out;
    });
  };
  const check = (field: keyof CardDraftErrors) => setErrors((current) => ({ ...current, [field]: validateCardDraft(draft)[field] }));
  const toggle = (key: "labelIds" | "assigneeIds", id: string) =>
    update({ [key]: draft[key].includes(id) ? draft[key].filter((x) => x !== id) : [...draft[key], id] });

  const submit = async () => {
    if (busy) return;
    const all = validateCardDraft(draft);
    setErrors(all);
    if (Object.values(all).some(Boolean)) {
      window.setTimeout(() => document.querySelector<HTMLElement>("[data-card-form] [aria-invalid='true']")?.focus(), 0);
      return;
    }
    setBusy(true);
    setSaveError(null);
    try {
      if (!card) {
        let saved: CardSummary | CardDetail = await api.projects.createCard(board.id, cardCreateInput(draft));
        // From here the card is there with its title; say what is missing rather than leave the person guessing.
        const problems: string[] = [];
        const rest = cardUpdateInput(draft, null);
        if (!isEmptyUpdate(rest)) {
          try {
            saved = await api.projects.updateCard(saved.id, rest);
          } catch (err) {
            problems.push(err instanceof Error ? err.message : "Its other details were not saved.");
          }
        }
        // One at a time, in the order they were chosen: that is the order the card shows them in.
        const missed: string[] = [];
        for (const file of pictures.images) {
          try {
            saved = await api.projects.addAttachment(saved.id, { name: file.name, sizeBytes: file.size, mimeType: file.type, file });
          } catch {
            missed.push(file.name);
          }
        }
        if (missed.length) problems.push(missed.length === 1 ? `The image ${missed[0]} was not uploaded.` : `${missed.length} images were not uploaded.`);
        onSaved(saved, "added", problems.join(" ") || undefined);
        return;
      }
      if (draft.laneId !== card.laneId && !(await onMove(card.id, draft.laneId))) {
        setSaveError("The card was not moved. Nothing else was saved.");
        return;
      }
      const input = cardUpdateInput(draft, card);
      const saved = isEmptyUpdate(input) ? card : await api.projects.updateCard(card.id, input);
      const lane = board.lanes.find((l) => l.id === draft.laneId);
      onSaved({ ...saved, laneId: draft.laneId, done: lane?.done ?? saved.done }, "updated");
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const editingArchived = Boolean(card?.archivedAt);

  return (
    <Modal
      open={open}
      onClose={onClose}
      icon={card ? Pencil : ListTodo}
      title={card ? `Edit ${card.ref}` : "Add a card"}
      className="w-[680px]!"
      footer={
        <>
          {card && !editingArchived ? (
            <Button variant="ghost" icon={Archive} className="mr-auto" onClick={() => onArchive(card)}>
              Archive card
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" onClick={() => void submit()} busy={busy} busyLabel={!card && pictures.images.length ? "Adding images..." : "Saving..."}>
            {card ? "Save card" : "Add card"}
          </Button>
        </>
      }
    >
      <form
        // bb-form--stacked: in Standard every label sits above its field and every well is one height, so the two columns line up.
        className="bb-form--stacked flex flex-col gap-4"
        noValidate
        data-card-form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        // Before the description editor sees it: a pasted or dropped picture goes to Images, wherever the caret is.
        onPasteCapture={(event) => {
          const images = card ? [] : pastedImages(event.clipboardData);
          if (images.length === 0 || busy) return;
          event.preventDefault();
          event.stopPropagation();
          pictures.add(images);
        }}
        onDragOver={(event) => {
          if (!card && event.dataTransfer.types.includes("Files")) event.preventDefault();
        }}
        onDropCapture={(event) => {
          if (card || !event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.stopPropagation();
          const images = droppedImages(event.dataTransfer);
          if (images.length && !busy) pictures.add(images);
        }}
      >
        {!card ? <Note size="body">Add the details now or later. Checklist items, other files and comments go on the card once it is added.</Note> : null}
        <TextField
          label="Title"
          value={draft.title}
          onValueChange={(title) => update({ title })}
          // Leaving an empty title says nothing yet (Add card does): an error appearing on the way to another field
          // would push that field down under the pointer and swallow the click.
          onBlur={() => {
            if (draft.title.trim() || errors.title) check("title");
          }}
          error={errors.title}
          placeholder="What needs doing?"
          maxLength={CARD_TITLE_MAX}
          data-autofocus
        />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Lane"
            value={draft.laneId}
            error={errors.laneId}
            onChange={(e) => update({ laneId: e.target.value })}
            options={board.lanes.map((l) => ({ value: l.id, label: l.name }))}
          />
          <PriorityPicker value={draft.priority} onChange={(priority) => update({ priority })} />
          <div className="flex flex-col gap-1.5 sm:col-span-2" role="group" aria-labelledby="card-form-assignees">
            <span id="card-form-assignees" className="bb-label">
              Assignees <span className="bb-muted font-normal normal-case">(optional)</span>
            </span>
            <div className="flex min-h-10 flex-wrap items-center gap-2">
              {chosen.length === 0 ? <span className="bb-muted text-[14px]">Nobody yet</span> : null}
              {chosen.map((p) => (
                <span key={p.id} className="bb-chip inline-flex items-center gap-1.5 py-0.5 pr-1 pl-1">
                  <Avatar name={p.name} color={p.role.color} src={p.avatarUrl} size="sm" />
                  <RoleName name={p.name} color={p.role.color} />
                  {p.id === boundId ? <span className="w-1" /> : <IconButton label={`Remove ${p.name}`} icon={X} size="sm" onClick={() => toggle("assigneeIds", p.id)} />}
                </span>
              ))}
              <Menu
                label="Assign people"
                searchPlaceholder="Search members"
                emptyText="No member matches"
                items={members
                  .filter((m) => m.person.id !== boundId)
                  .filter((m) => !leave.inactiveIds.has(m.person.id) || draft.assigneeIds.includes(m.person.id))
                  .map((m) => ({
                    id: m.person.id,
                    kind: "checkbox" as const,
                    label: m.person.name,
                    description: m.person.role.name,
                    leading: <Avatar name={m.person.name} src={m.person.avatarUrl} color={m.person.role.color} size="sm" />,
                    checked: draft.assigneeIds.includes(m.person.id),
                    onSelect: () => toggle("assigneeIds", m.person.id),
                  }))}
                trigger={
                  <Button size="sm" variant="ghost" icon={UserPlus}>
                    {chosen.length ? "Change" : "Assign people"}
                  </Button>
                }
              />
            </div>
          </div>
          <DateField
            label="Start date"
            optional
            clearable
            value={draft.startOn}
            today={today}
            max={draft.dueOn || undefined}
            error={errors.startOn}
            onValueChange={(startOn) => update({ startOn })}
            onBlur={() => check("startOn")}
          />
          <DateField
            label="Due date"
            optional
            clearable
            quickPicks
            value={draft.dueOn}
            today={today}
            min={draft.startOn || undefined}
            error={errors.dueOn}
            onValueChange={(dueOn) => update({ dueOn })}
          />
          {board.labels.length > 0 ? (
            <div className="flex flex-col gap-1.5 sm:col-span-2" role="group" aria-labelledby="card-form-labels">
              <span id="card-form-labels" className="bb-label">
                Labels <span className="bb-muted font-normal normal-case">(optional)</span>
              </span>
              <div className="flex min-h-10 flex-wrap items-center gap-1.5">
                {draft.labelIds.length === 0 ? <span className="bb-muted text-[14px]">No labels</span> : null}
                {board.labels
                  .filter((l) => draft.labelIds.includes(l.id))
                  .map((l) => (
                    <Chip key={l.id} label={l.name} swatch={l.color} onRemove={() => toggle("labelIds", l.id)} removeLabel={`Remove label ${l.name}`} />
                  ))}
                <Menu
                  label="Labels"
                  items={board.labels.map((l) => ({
                    id: l.id,
                    kind: "checkbox" as const,
                    label: l.name,
                    leading: <span className="bb-chip__swatch" style={{ "--chip": l.color } as CSSProperties} aria-hidden />,
                    checked: draft.labelIds.includes(l.id),
                    onSelect: () => toggle("labelIds", l.id),
                  }))}
                  trigger={
                    <Button size="sm" variant="ghost" icon={Tag}>
                      {draft.labelIds.length ? "Change" : "Add label"}
                    </Button>
                  }
                />
              </div>
            </div>
          ) : null}
        </div>
        <div className="flex flex-col gap-2">
          <span className="bb-label">
            Description <span className="bb-muted font-normal normal-case">(optional)</span>
          </span>
          {/* Reads as the finished text while you type, as in the card sheet. Markdown stays the saved format. */}
          <LazyRichEditor
            key={formKey}
            className="bb-cardform__desc"
            label="Description"
            placeholder="Add details, links and what done looks like"
            initialMarkdown={draft.description}
            readOnly={improving}
            onChange={(description) => update({ description })}
            onReady={(editor) => {
              editorApi.current = editor;
            }}
          />
          <span className="flex flex-wrap items-center justify-between gap-2">
            <AiImproveButton
              getText={() => editorApi.current?.getMarkdown() ?? draft.description}
              apply={(text) => {
                editorApi.current?.setMarkdown(text);
                update({ description: text });
              }}
              onBusyChange={setImproving}
            />
          </span>
          {errors.description ? (
            <p className="bb-field__error m-0" role="alert">
              {errors.description}
            </p>
          ) : null}
        </div>
        {!card ? <CardImagePicker {...pictures} disabled={busy} /> : null}
        <LeaveWarning lines={leave.lines} />
        {saveError ? (
          <Alert tone="danger" title={card ? "Could not save" : "Card not added"}>
            {saveError}
          </Alert>
        ) : null}
      </form>
    </Modal>
  );
}

/** The colour dot of each priority, in the shape SegmentedControl draws its option icons in. */
const dotIcon = (priority: CardPriority) => {
  const Dot = () => <PriorityDot priority={priority} />;
  Dot.displayName = `PriorityDot(${priority})`;
  return Dot as unknown as LucideIcon;
};
const PRIORITY_ICON: Record<CardPriority, LucideIcon> = { low: dotIcon("low"), medium: dotIcon("medium"), high: dotIcon("high") };

/** Low, Medium or High as tabs, like the board's Board / List switch. The colour dot sits in each tab with its word. */
function PriorityPicker({ value, onChange }: { value: CardPriority; onChange: (priority: CardPriority) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span id="card-form-priority" className="bb-label">
        Priority
      </span>
      <SegmentedControl<CardPriority>
        label="Priority"
        look="tabs"
        block
        value={value}
        onValueChange={onChange}
        options={PRIORITIES.map((p) => ({ value: p.value, label: p.label, icon: PRIORITY_ICON[p.value] }))}
      />
    </div>
  );
}
