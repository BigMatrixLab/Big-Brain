"use client";

import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { ChatMessageRecord } from "@big-brain/types";
import { useToast, type MessageMention, type WorkAttachment } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { FilePreviewDrawer } from "@/shared/files/file-preview-drawer";
import { useDownloadFile } from "@/shared/files/use-download-file";
import { chatHref } from "../lib/chat-view";
import { EmojiPicker } from "./emoji-picker";
import type { MessageHandlers } from "./message-row";

export interface MessageActionsOptions {
  channelId: string;
  viewerId: string;
  /** Called with each record the server sends back. */
  onRecord: (record: ChatMessageRecord) => void;
  /** Called when a message is pinned (+1) or unpinned (-1). */
  onPinnedChange?: (delta: number) => void;
  /** Project channels: "Create card" in the message menu. Left out elsewhere. */
  onCreateCard?: (messageId: string) => void;
}

/**
 * Handlers shared by the channel log and the thread pane: reactions (with the
 * emoji picker), pin, copy link, edit, delete with Undo, and mentions.
 */
export function useMessageActions({ channelId, viewerId, onRecord, onPinnedChange, onCreateCard }: MessageActionsOptions) {
  const { toast } = useToast();
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ messageId: string; anchor: HTMLElement } | null>(null);
  const [viewing, setViewing] = useState<WorkAttachment | null>(null);
  const { download } = useDownloadFile();

  const fail = useCallback(
    (title: string, error: unknown) =>
      toast({ tone: "danger", title, description: error instanceof Error ? error.message : undefined }),
    [toast],
  );

  const react = useCallback(
    (messageId: string, emoji: string) => {
      api.chat
        .react(messageId, emoji)
        .then(onRecord)
        .catch((e: unknown) => fail("Could not add your reaction", e));
    },
    [onRecord, fail],
  );

  const handlers = useMemo<Omit<MessageHandlers, "onReply" | "onRetry" | "onDiscard">>(
    () => ({
      onToggleReaction: react,
      onVotePoll: (messageId, options) => {
        api.chat
          .vote(messageId, options)
          .then(onRecord)
          .catch((e: unknown) => fail("Could not save your vote", e));
      },
      onClosePoll: (messageId) => {
        api.chat
          .closePoll(messageId)
          .then((record) => {
            onRecord(record);
            toast({ title: "Poll ended" });
          })
          .catch((e: unknown) => fail("Could not end the poll", e));
      },
      onAddReaction: (messageId) => {
        const anchor =
          document.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"] .bb-msg`) ??
          document.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(messageId)}"]`);
        if (anchor) setPicker({ messageId, anchor });
      },
      onPin: (messageId, pinned) => {
        api.chat
          .pin(messageId, pinned)
          .then((record) => {
            onRecord(record);
            onPinnedChange?.(pinned ? 1 : -1);
            toast({
              title: pinned ? "Message pinned" : "Message unpinned",
              onUndo: () => {
                api.chat
                  .pin(messageId, !pinned)
                  .then((r) => {
                    onRecord(r);
                    onPinnedChange?.(pinned ? -1 : 1);
                  })
                  .catch((e: unknown) => fail("Could not undo", e));
              },
            });
          })
          .catch((e: unknown) => fail(pinned ? "Could not pin the message" : "Could not unpin the message", e));
      },
      onCopyLink: (messageId) => {
        const url = `${window.location.origin}${chatHref(channelId, { message: messageId })}`;
        navigator.clipboard
          ?.writeText(url)
          .then(() => toast({ title: "Link copied" }))
          .catch(() => toast({ tone: "danger", title: "Could not copy the link", description: url }));
      },
      onCreateCard,
      onOpenFile: (_messageId, file) => setViewing(file),
      onEdit: (messageId) => setEditingId(messageId),
      onCancelEdit: () => setEditingId(null),
      onSaveEdit: async (messageId, text) => {
        try {
          onRecord(await api.chat.edit(messageId, text));
          setEditingId(null);
          return true;
        } catch {
          return false;
        }
      },
      onDelete: (messageId) => {
        api.chat
          .delete(messageId)
          .then((record) => {
            onRecord(record);
            toast({
              title: "Message deleted",
              onUndo: () => {
                api.chat
                  .restore(messageId)
                  .then(onRecord)
                  .catch((e: unknown) => fail("Could not bring the message back", e));
              },
            });
          })
          .catch((e: unknown) => fail("Could not delete the message", e));
      },
      onMentionClick: (mention: MessageMention) => {
        if (mention.id === "everyone" || mention.id === viewerId) return;
        api.chat
          .startDm([mention.id])
          .then((dm) => router.push(chatHref(dm.id)))
          .catch((e: unknown) => fail(`Could not open a message to ${mention.name ?? mention.handle}`, e));
      },
    }),
    [channelId, viewerId, onRecord, onPinnedChange, onCreateCard, react, toast, fail, router],
  );

  const pickerElement: ReactNode = (
    <>
      <FilePreviewDrawer
        open={viewing !== null}
        onClose={() => setViewing(null)}
        file={
          viewing
            ? { id: viewing.id, name: viewing.name, mimeType: viewing.mimeType ?? "", sizeBytes: viewing.sizeBytes ?? 0 }
            : null
        }
        getUrl={() => api.files.url(viewing?.id ?? "")}
        onDownload={() =>
          viewing ? download(viewing.id, viewing.name, () => api.files.url(viewing.id, { download: true })) : undefined
        }
      />
      <EmojiPicker
      open={picker !== null}
      anchor={picker?.anchor ?? null}
      label="Add a reaction"
      onClose={() => setPicker(null)}
      onPick={(emoji) => {
        if (picker) react(picker.messageId, emoji);
        setPicker(null);
      }}
    />
    </>
  );

  return { handlers, editingId, setEditingId, pickerElement };
}
