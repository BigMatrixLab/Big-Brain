"use client";

import { Pin, RotateCcw, Users } from "lucide-react";
import type { ChatPerson, ChatPresence } from "@big-brain/types";
import { formatDateTime, formatShortDate } from "@big-brain/shared";
import { Alert, Avatar, Button, EmptyState, Modal, RoleBadge, RoleName, SkeletonItem } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { PersonLink } from "@/shared/people/person-link";

const PRESENCE_WORD: Record<ChatPresence, string> = { online: "Online", away: "Away", offline: "Offline" };

export interface MembersDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  members: ChatPerson[];
}

/** Everyone in the conversation, with role and presence in words. */
export function MembersDialog({ open, onClose, title, members }: MembersDialogProps) {
  return (
    <Modal open={open} onClose={onClose} title={`Members of ${title}`} icon={Users}>
      <ul className="m-0 flex max-h-[60dvh] list-none flex-col gap-1 overflow-y-auto p-0">
        {members.map((p) => (
          <li key={p.id} className="flex items-center gap-3 rounded-md px-1 py-1.5">
            <Avatar name={p.name} src={p.avatarUrl} color={p.role.color} presence={p.presence} />
            <span className="flex min-w-0 flex-1 flex-col">
              <PersonLink person={p} colored />
              <span className="bb-muted text-[12px]">{PRESENCE_WORD[p.presence]}</span>
            </span>
            <RoleBadge role={p.role} />
          </li>
        ))}
      </ul>
    </Modal>
  );
}

export interface PinnedDialogProps {
  open: boolean;
  onClose: () => void;
  channelId: string;
  title: string;
  onJump: (messageId: string) => void;
}

/** Pinned messages, newest first, each with a way back to it in the log. */
export function PinnedDialog({ open, onClose, channelId, title, onJump }: PinnedDialogProps) {
  const pinned = useResource(() => (open ? api.chat.pinned(channelId) : Promise.resolve([])), [open, channelId]);
  return (
    <Modal open={open} onClose={onClose} title={`Pinned in ${title}`} icon={Pin}>
      {pinned.status === "loading" && (
        <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading pinned messages">
          <SkeletonItem leading="avatar" />
          <SkeletonItem leading="avatar" />
        </div>
      )}
      {pinned.status === "error" && (
        <Alert
          tone="danger"
          title="Could not load pinned messages"
          actions={
            <Button size="sm" icon={RotateCcw} onClick={pinned.reload}>
              Retry
            </Button>
          }
        >
          {pinned.error.message}
        </Alert>
      )}
      {pinned.status === "ready" && pinned.data.length === 0 && (
        <EmptyState icon={Pin} title="Nothing pinned yet" headingLevel={3}>
          Pin a message from its actions to keep it here for everyone.
        </EmptyState>
      )}
      {pinned.status === "ready" && pinned.data.length > 0 && (
        <ul className="m-0 flex max-h-[60dvh] list-none flex-col gap-2 overflow-y-auto p-0">
          {pinned.data.map((m) => (
            <li key={m.id} className="flex flex-col gap-1.5 rounded-card border border-separator p-3">
              <span className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                {m.author && <RoleName name={m.author.name} color={m.author.role.color} />}
                <time className="bb-msg__time" dateTime={m.createdAt} title={formatDateTime(m.createdAt)}>
                  {formatShortDate(m.createdAt)}
                </time>
              </span>
              <span className="line-clamp-4 text-[14px] break-words whitespace-pre-wrap">{m.text}</span>
              <Button
                size="sm"
                variant="ghost"
                className="self-start"
                onClick={() => {
                  onClose();
                  onJump(m.id);
                }}
              >
                Go to message
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
