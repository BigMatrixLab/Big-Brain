"use client";

import { useEffect, useRef, useState } from "react";
import { ExternalLink, FileText, FolderOpen, Image as ImageIcon, Link as LinkIcon, RotateCcw } from "lucide-react";
import type { ChatFileKind, ChatMessageRecord } from "@big-brain/types";
import { formatShortDate } from "@big-brain/shared";
import { Alert, Button, EmptyState, formatFileSize, Modal, SkeletonItem } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useImageUrl, useInView } from "@/shared/files/use-image-url";
import { documentEntries, imageEntries, linkEntries } from "../lib/file-links";

const TABS: { kind: ChatFileKind; label: string; icon: typeof FileText }[] = [
  { kind: "images", label: "Images", icon: ImageIcon },
  { kind: "documents", label: "Documents", icon: FileText },
  { kind: "links", label: "Links", icon: LinkIcon },
];

export interface FilesDialogProps {
  open: boolean;
  onClose: () => void;
  channelId: string;
  title: string;
  onJump: (messageId: string) => void;
}

/** Everything shared in the channel: pictures, files and links, each with who sent it and a way back to the message. */
export function FilesDialog({ open, onClose, channelId, title, onJump }: FilesDialogProps) {
  return open ? <FilesBody onClose={onClose} channelId={channelId} title={title} onJump={onJump} /> : null;
}

type State = { status: "loading" } | { status: "error"; message: string } | { status: "ready"; messages: ChatMessageRecord[]; next: string | null; more: boolean };

function FilesBody({ onClose, channelId, title, onJump }: Omit<FilesDialogProps, "open">) {
  const [kind, setKind] = useState<ChatFileKind>("images");
  const [state, setState] = useState<State>({ status: "loading" });
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let live = true;
    setState({ status: "loading" });
    api.chat
      .files(channelId, kind)
      .then((page) => live && setState({ status: "ready", messages: page.items, next: page.nextBefore, more: false }))
      .catch((e: Error) => live && setState({ status: "error", message: e.message }));
    return () => {
      live = false;
    };
  }, [channelId, kind, tries]);

  async function loadMore() {
    if (state.status !== "ready" || !state.next) return;
    const { messages, next } = state;
    setState({ ...state, more: true });
    try {
      const page = await api.chat.files(channelId, kind, next);
      setState({ status: "ready", messages: [...messages, ...page.items], next: page.nextBefore, more: false });
    } catch (e) {
      setState({ status: "error", message: (e as Error).message });
    }
  }

  const jump = (id: string) => {
    onClose();
    onJump(id);
  };

  return (
    <Modal open onClose={onClose} title={`Files in ${title}`} icon={FolderOpen}>
      <div className="flex flex-col gap-3">
        <div className="flex gap-1" role="group" aria-label="Kind of file">
          {TABS.map((t) => (
            <Button key={t.kind} size="sm" variant={t.kind === kind ? "secondary" : "ghost"} icon={t.icon} aria-pressed={t.kind === kind} onClick={() => setKind(t.kind)}>
              {t.label}
            </Button>
          ))}
        </div>
        {state.status === "loading" && (
          <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading files">
            <SkeletonItem />
            <SkeletonItem />
          </div>
        )}
        {state.status === "error" && (
          <Alert
            tone="danger"
            title="Could not load files"
            actions={
              <Button size="sm" icon={RotateCcw} onClick={() => setTries((n) => n + 1)}>
                Retry
              </Button>
            }
          >
            {state.message}
          </Alert>
        )}
        {state.status === "ready" && <Results kind={kind} messages={state.messages} onJump={jump} />}
        {state.status === "ready" && state.next && (
          <Button variant="secondary" className="self-center" disabled={state.more} onClick={() => void loadMore()}>
            {state.more ? "Loading" : "Show older"}
          </Button>
        )}
      </div>
    </Modal>
  );
}

function Results({ kind, messages, onJump }: { kind: ChatFileKind; messages: ChatMessageRecord[]; onJump: (id: string) => void }) {
  const empty = {
    images: "No images yet",
    documents: "No documents yet",
    links: "No links yet",
  }[kind];
  const Icon = TABS.find((t) => t.kind === kind)?.icon ?? FileText;
  const none = (
    <EmptyState icon={Icon} title={empty} headingLevel={3}>
      Anything shared in this channel shows up here.
    </EmptyState>
  );
  if (kind === "images") {
    const items = imageEntries(messages);
    if (items.length === 0) return none;
    return (
      <ul className="m-0 grid max-h-[60dvh] list-none grid-cols-3 gap-2 overflow-y-auto p-0 sm:grid-cols-4">
        {items.map((e) => (
          <li key={e.item.id} className="flex flex-col gap-1">
            <Thumb fileId={e.item.id} name={e.item.name} onOpen={() => onJump(e.messageId)} />
            <span className="type-meta truncate text-text-muted" title={`${e.authorName}, ${formatShortDate(e.createdAt)}`}>
              {e.authorName}, {formatShortDate(e.createdAt)}
            </span>
          </li>
        ))}
      </ul>
    );
  }
  if (kind === "documents") {
    const items = documentEntries(messages);
    if (items.length === 0) return none;
    return (
      <ul className="m-0 flex max-h-[60dvh] list-none flex-col gap-2 overflow-y-auto p-0">
        {items.map((e) => (
          <li key={e.item.id} className="flex items-center gap-3 rounded-card border border-separator p-3">
            <FileText className="bb-ico shrink-0 text-text-muted" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="type-ui block truncate text-text">{e.item.name}</span>
              <span className="type-meta block text-text-muted">
                {formatFileSize(e.item.sizeBytes)} · {e.authorName}, {formatShortDate(e.createdAt)}
              </span>
            </span>
            <Button size="sm" variant="ghost" onClick={() => onJump(e.messageId)}>
              Show message
            </Button>
          </li>
        ))}
      </ul>
    );
  }
  const items = linkEntries(messages);
  if (items.length === 0) return none;
  return (
    <ul className="m-0 flex max-h-[60dvh] list-none flex-col gap-2 overflow-y-auto p-0">
      {items.map((e, i) => (
        <li key={`${e.messageId}-${i}`} className="flex items-center gap-3 rounded-card border border-separator p-3">
          <LinkIcon className="bb-ico shrink-0 text-text-muted" aria-hidden />
          <span className="min-w-0 flex-1">
            <a className="bb-link type-ui block truncate" href={e.item.url} target="_blank" rel="noopener noreferrer" title={e.item.url}>
              {e.item.host}
              <ExternalLink className="bb-ico ml-1 inline" aria-hidden />
              <span className="bb-sr"> (opens in a new tab)</span>
            </a>
            <span className="type-meta block truncate text-text-muted">
              {e.item.url} · {e.authorName}, {formatShortDate(e.createdAt)}
            </span>
          </span>
          <Button size="sm" variant="ghost" onClick={() => onJump(e.messageId)}>
            Show message
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** A square picture that loads its signed link only when it nears the screen. Clicking jumps to the message. */
function Thumb({ fileId, name, onOpen }: { fileId: string; name: string; onOpen: () => void }) {
  const box = useRef<HTMLButtonElement>(null);
  const near = useInView(box);
  const image = useImageUrl(fileId, { enabled: near });
  return (
    <button ref={box} type="button" className="block aspect-square w-full overflow-hidden rounded-card border border-separator bg-surface-sunken p-0" aria-label={`Show message with ${name}`} onClick={onOpen}>
      {image.url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a signed URL: next/image is off (static export)
        <img src={image.url} alt={name} loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : (
        <span className="block h-full w-full animate-pulse bg-surface-sunken" aria-hidden />
      )}
    </button>
  );
}
