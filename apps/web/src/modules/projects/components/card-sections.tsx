"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { ArrowDown, ArrowUp, Download, Ellipsis, FolderOpen, ListChecks, MessageCircle, Paperclip, Pencil, Plus, Trash2, X } from "lucide-react";
import type { CardDetail, ChecklistItem, PersonRef } from "@big-brain/types";
import { MentionComposer } from "@/shared/mentions/mention-composer";
import { formatDateTime, formatRelative, formatShortDate } from "@big-brain/shared";
import {
  Avatar,
  Button,
  Checkbox,
  FileDrop,
  IconButton,
  Menu,
  MessageText,
  Note,
  TextArea,
  TextField,
  formatFileSize,
  useToast,
} from "@big-brain/ui";
import { PersonLink } from "@/shared/people/person-link";
import { api } from "@/shared/api/client";
import { useViewer } from "@/shared/session/viewer";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { FilePreviewDrawer } from "@/shared/files/file-preview-drawer";
import { isPreviewableImage } from "@/shared/files/read-image-size";
import { CardImageTile } from "./card-attachment-images";
import { FileIcon } from "./bits";
import { CardFilesPicker } from "./card-files-picker";
import { useUploadQueue } from "./upload-queue";

type SetCard = (card: CardDetail) => void;

function message(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

function SectionHeading({ icon: Icon, children, id }: { icon: typeof ListChecks; children: string; id: string }) {
  return (
    <h3 id={id} className="bb-label m-0 flex items-center gap-1.5">
      <Icon className="bb-ico" aria-hidden />
      {children}
    </h3>
  );
}

// ---------- Checklist ----------

export function CardChecklist({ card, setCard }: { card: CardDetail; setCard: SetCard }) {
  const { toast } = useToast();
  const editable = card.permissions.canEdit && !card.archivedAt;
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | undefined>();
  const [adding, setAdding] = useState(false);
  const items = card.checklistItems;
  const done = items.filter((i) => i.done).length;
  const percent = items.length ? Math.round((done / items.length) * 100) : 0;
  const rowRefs = useRef(new Map<string, HTMLInputElement>());
  const [focusId, setFocusId] = useState<string | null>(null);

  useEffect(() => {
    if (!focusId) return;
    rowRefs.current.get(focusId)?.focus();
    setFocusId(null);
  }, [card, focusId]);

  const run = async (call: () => Promise<CardDetail>, failTitle: string) => {
    try {
      setCard(await call());
      return true;
    } catch (err) {
      toast({ tone: "danger", title: failTitle, description: message(err, "Check your connection and try again.") });
      return false;
    }
  };

  const toggle = (item: ChecklistItem, next: boolean) => {
    // Show the tick at once; the request follows.
    setCard({
      ...card,
      checklistItems: items.map((i) => (i.id === item.id ? { ...i, done: next } : i)),
      checklist: { done: done + (next ? 1 : -1), total: items.length },
    });
    void run(() => api.projects.updateChecklistItem(card.id, item.id, { done: next }), "Checklist not updated").then((ok) => {
      if (!ok) setCard(card);
    });
  };

  const move = (item: ChecklistItem, delta: number) => {
    const from = items.indexOf(item);
    const to = from + delta;
    if (to < 0 || to >= items.length) return;
    setFocusId(item.id);
    void run(() => api.projects.moveChecklistItem(card.id, item.id, to), "Item not moved");
  };

  const remove = (item: ChecklistItem) => {
    const index = items.indexOf(item);
    void run(() => api.projects.removeChecklistItem(card.id, item.id), "Item not removed").then((ok) => {
      if (!ok) return;
      toast({
        title: "Checklist item removed",
        description: item.text,
        onUndo: () =>
          void run(async () => {
            const added = await api.projects.addChecklistItem(card.id, item.text);
            const restored = added.checklistItems[added.checklistItems.length - 1];
            if (restored && item.done) await api.projects.updateChecklistItem(card.id, restored.id, { done: true });
            return restored ? api.projects.moveChecklistItem(card.id, restored.id, index) : added;
          }, "Item not restored"),
      });
    });
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) {
      setDraftError("Type the item, then press Enter.");
      return;
    }
    setAdding(true);
    const ok = await run(() => api.projects.addChecklistItem(card.id, text), "Item not added");
    setAdding(false);
    if (ok) setDraft("");
  };

  const onItemKey = (item: ChecklistItem) => (event: KeyboardEvent<HTMLInputElement>) => {
    if (!editable || !event.altKey) return;
    if (event.key === "ArrowUp") {
      event.preventDefault();
      move(item, -1);
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      move(item, 1);
    }
  };

  return (
    <section aria-labelledby="card-checklist" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <SectionHeading id="card-checklist" icon={ListChecks}>
          Checklist
        </SectionHeading>
        {items.length ? <span className="type-meta text-text-muted">{`${done} of ${items.length} done`}</span> : null}
      </div>
      {items.length ? (
        <div
          className="bb-progress"
          role="progressbar"
          aria-label="Checklist progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={`${done} of ${items.length} done`}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
      ) : (
        <Note size="small">{editable ? "Break the card into steps. Each one ticks off as it is done." : "No checklist."}</Note>
      )}
      {items.length ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {items.map((item, i) => (
            <li key={item.id} className="flex items-center gap-2 rounded-control px-1 hover:bg-surface-raised">
              <Checkbox
                ref={(el) => {
                  if (el) rowRefs.current.set(item.id, el);
                  else rowRefs.current.delete(item.id);
                }}
                className="min-w-0 flex-1 py-1"
                checked={item.done}
                disabled={!editable}
                onCheckedChange={(next) => toggle(item, next)}
                onKeyDown={onItemKey(item)}
                aria-keyshortcuts={editable ? "Alt+ArrowUp Alt+ArrowDown" : undefined}
                label={<span className={item.done ? "text-text-muted line-through" : undefined}>{item.text}</span>}
              />
              {editable ? (
                <Menu
                  label={`Actions for ${item.text}`}
                  align="end"
                  items={[
                    { id: "up", label: "Move up", icon: ArrowUp, shortcut: "Alt+↑", disabled: i === 0, onSelect: () => move(item, -1) },
                    { id: "down", label: "Move down", icon: ArrowDown, shortcut: "Alt+↓", disabled: i === items.length - 1, onSelect: () => move(item, 1) },
                    { id: "sep", kind: "separator" },
                    { id: "remove", label: "Remove item", icon: Trash2, danger: true, onSelect: () => remove(item) },
                  ]}
                  trigger={<IconButton label={`Actions for ${item.text}`} tooltip="Item actions" icon={Ellipsis} size="sm" />}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {editable ? (
        <form className="flex items-end gap-2" onSubmit={add} noValidate>
          <TextField
            label="Add an item"
            className="min-w-0 flex-1"
            value={draft}
            maxLength={200}
            error={draftError}
            onValueChange={(v) => {
              setDraft(v);
              if (draftError && v.trim()) setDraftError(undefined);
            }}
            autoComplete="off"
          />
          <Button type="submit" icon={Plus} busy={adding} busyLabel="Adding...">
            Add item
          </Button>
        </form>
      ) : null}
    </section>
  );
}

// ---------- Attachments ----------

const MAX_BYTES = 25 * 1024 * 1024;

/**
 * The card's files. A file dropped here is uploaded to the project's Files too; "Add from project files" puts files already
 * in the project on the card. One file can sit on many cards; removing it here leaves it in Files and on the others.
 */
export function CardAttachments({ card, setCard }: { card: CardDetail; setCard: SetCard }) {
  const editable = card.permissions.canEdit && !card.archivedAt;
  const cardRef = useRef(card.id);
  cardRef.current = card.id;
  const { download, downloading } = useDownloadFile();
  const { toast } = useToast();
  const [picking, setPicking] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [viewing, setViewing] = useState<CardDetail["attachments"][number] | null>(null);
  // Pictures show as previews; every other kind of file stays in the list below them.
  const images = card.attachments.filter((a) => a.fileId && isPreviewableImage(a.mimeType, a.name));
  const others = card.attachments.filter((a) => !images.includes(a));
  const downloadOf = (a: CardDetail["attachments"][number]) => void download(a.id, a.name, () => api.files.url(a.fileId as string, { download: true }));
  // The bytes go to a signed URL first, then the card records the file (and the project's Files with it).
  const queue = useUploadQueue(async (file) => {
    setCard(await api.projects.addAttachment(cardRef.current, { name: file.name, sizeBytes: file.size, mimeType: file.type, file }));
  });

  const remove = (attachmentId: string, name: string) => {
    setRemoving(attachmentId);
    api.projects
      .removeAttachment(cardRef.current, attachmentId)
      .then((next) => {
        setCard(next);
        toast({ title: `Removed ${name} from this card`, description: "It stays in the project's Files." });
      })
      .catch((err: unknown) => toast({ tone: "danger", title: "Could not remove the file", description: message(err, "Check your connection and try again.") }))
      .finally(() => setRemoving(null));
  };

  return (
    <section aria-labelledby="card-files" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <SectionHeading id="card-files" icon={Paperclip}>
          Attachments
        </SectionHeading>
        {editable ? (
          <Button size="sm" variant="secondary" icon={FolderOpen} onClick={() => setPicking(true)}>
            Add from project files
          </Button>
        ) : null}
      </div>
      {picking ? (
        <CardFilesPicker
          card={card}
          onClose={() => setPicking(false)}
          onAttached={(next) => {
            setPicking(false);
            setCard(next);
          }}
        />
      ) : null}
      {images.length ? (
        <ul aria-label="Pictures" className="m-0 grid list-none grid-cols-2 gap-2 p-0 sm:grid-cols-3">
          {images.map((a) => (
            <CardImageTile
              key={a.id}
              attachment={a}
              onOpen={() => setViewing(a)}
              onDownload={() => downloadOf(a)}
              downloading={downloading === a.id}
              onRemove={editable ? () => remove(a.id, a.name) : undefined}
              removing={removing === a.id}
            />
          ))}
        </ul>
      ) : null}
      <FilePreviewDrawer
        open={viewing !== null}
        onClose={() => setViewing(null)}
        file={viewing?.fileId ? { id: viewing.fileId, name: viewing.name, mimeType: viewing.mimeType, sizeBytes: viewing.sizeBytes } : null}
        getUrl={() => api.files.url(viewing?.fileId ?? "")}
        onDownload={() => (viewing ? downloadOf(viewing) : undefined)}
      />
      {others.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {others.map((a) => (
            <li key={a.id} className="flex items-center gap-3 rounded-control border border-separator p-2">
              <FileIcon mimeType={a.mimeType} name={a.name} />
              <span className="flex min-w-0 flex-1 flex-col">
                {a.fileId ? (
                  <button
                    type="button"
                    className="truncate rounded-control text-left text-[14px] font-medium text-accent-text hover:underline"
                    onClick={() => void download(a.id, a.name, () => api.files.url(a.fileId as string, { download: true }))}
                  >
                    {a.name}
                  </button>
                ) : (
                  <span className="truncate text-[14px] font-medium">{a.name}</span>
                )}
                <span className="type-meta truncate text-text-muted">
                  {formatFileSize(a.sizeBytes)} · {a.uploadedBy.name} ·{" "}
                  <time dateTime={a.uploadedAt} title={formatDateTime(a.uploadedAt)}>
                    {formatShortDate(a.uploadedAt)}
                  </time>
                </span>
              </span>
              <IconButton
                label={a.fileId ? `Download ${a.name}` : `${a.name} has no stored file`}
                tooltip={a.fileId ? "Download" : "No stored file"}
                icon={Download}
                size="sm"
                disabled={!a.fileId || downloading === a.id}
                onClick={() => void download(a.id, a.name, () => api.files.url(a.fileId as string, { download: true }))}
              />
              {editable ? (
                <IconButton
                  label={`Remove ${a.name} from this card`}
                  tooltip="Remove from card"
                  icon={X}
                  size="sm"
                  disabled={removing === a.id}
                  onClick={() => remove(a.id, a.name)}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : !editable && images.length === 0 ? (
        <Note size="small">No files.</Note>
      ) : null}
      {editable ? <FileDrop title="Drop files here to attach them" multiple maxSize={MAX_BYTES} {...queue} /> : null}
    </section>
  );
}

// ---------- Comments ----------

export function CardComments({ card, setCard, people }: { card: CardDetail; setCard: SetCard; people: readonly PersonRef[] }) {
  const { viewer } = useViewer();
  const editable = card.permissions.canEdit && !card.archivedAt;
  const [editing, setEditing] = useState<string | null>(null);

  const send = async (text: string) => {
    const next = await api.projects.addComment(card.id, text);
    setCard(next);
  };

  return (
    <section aria-labelledby="card-comments" className="flex flex-col gap-3">
      <SectionHeading id="card-comments" icon={MessageCircle}>
        {`Comments${card.comments.length ? ` (${card.comments.length})` : ""}`}
      </SectionHeading>
      {card.comments.length === 0 ? <Note size="small">No comments yet.</Note> : null}
      <ol className="m-0 flex list-none flex-col gap-4 p-0">
        {card.comments.map((c) => (
          <li key={c.id} className="flex items-start gap-3">
            <Avatar name={c.author.name} color={c.author.role.color} src={c.author.avatarUrl} size="sm" className="mt-0.5" />
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <PersonLink person={c.author} colored />
                <time dateTime={c.createdAt} title={formatDateTime(c.createdAt)} className="type-meta text-text-muted">
                  {formatRelative(c.createdAt)}
                </time>
                {c.editedAt ? <span className="type-meta text-text-muted">(edited)</span> : null}
              </span>
              {editing === c.id ? (
                <EditComment
                  initial={c.text}
                  onCancel={() => setEditing(null)}
                  onSave={async (text) => {
                    setCard(await api.projects.editComment(card.id, c.id, text));
                    setEditing(null);
                  }}
                />
              ) : (
                <p className="m-0 whitespace-pre-line break-words text-[14px] leading-6">
                  <MessageText
                    text={c.text}
                    mentions={c.mentions.map((m) => ({ ...m, color: people.find((p) => p.id === m.id)?.role.color }))}
                    currentUserId={viewer.id}
                    fullNames
                  />
                </p>
              )}
              {editable && c.author.id === viewer.id && editing !== c.id ? (
                <span>
                  <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(c.id)} aria-label="Edit your comment">
                    Edit
                  </Button>
                </span>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      {editable ? (
        <MentionComposer
          people={people}
          excludeId={viewer.id}
          label="Write a comment"
          placeholder="Write a comment. Type @ to mention someone."
          formatBar="never"
          maxRows={8}
          onSend={(text) => send(text)}
        />
      ) : null}
    </section>
  );
}

function EditComment({ initial, onSave, onCancel }: { initial: string; onSave: (text: string) => Promise<void>; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const save = async () => {
    if (!text.trim()) {
      setError("Write something, or cancel to keep the comment as it was.");
      return;
    }
    setBusy(true);
    try {
      await onSave(text);
    } catch (err) {
      setError(message(err, "Comment not saved. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="flex flex-col gap-2"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      <TextArea label="Edit comment" value={text} onValueChange={setText} error={error} rows={3} maxRows={10} autoFocus />
      <span className="flex gap-2">
        <Button size="sm" onClick={() => void save()} busy={busy} busyLabel="Saving...">
          Save comment
        </Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </span>
    </div>
  );
}
