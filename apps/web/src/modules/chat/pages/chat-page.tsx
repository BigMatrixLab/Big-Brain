"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { MessageSquare } from "lucide-react";
import type { ChannelSummary, ChatPerson, ChatSearchHit } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, Skeleton, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { useViewer } from "@/shared/session/viewer";
import { firstName } from "@/shared/utils/names";
import { PageHeader } from "@/shell/page-header";
import { useShell } from "@/shell/shell-context";
import { PageError } from "@/shell/states";
import { VoiceRoomView } from "@/modules/voice/components/voice-room-view";
import { SavedMessages } from "../components/saved-messages";
import { ChannelList } from "../components/channel-list";
import { Conversation } from "../components/conversation";
import { NewChannelDialog, NewMessageDialog } from "../components/new-conversation-dialogs";
import { sidebarOrder } from "../lib/categories";
import { adjacentChannel, chatHref, patchChannel } from "../lib/chat-view";
import { prefetchChatEditorWhenIdle } from "../lib/editor-module";
import { useIsDesktop } from "../lib/use-is-desktop";

const LAST_KEY = "bb.chat.last";

function readLast(): string | null {
  try {
    return window.localStorage.getItem(LAST_KEY);
  } catch {
    return null;
  }
}

function writeLast(id: string): void {
  try {
    window.localStorage.setItem(LAST_KEY, id);
  } catch {
    // Storage can be blocked; the page still works without remembering.
  }
}

function isModalOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

/**
 * Chat (HANDOFF page 12): the channel list, the open conversation and its
 * thread. On phones the list and the conversation are separate screens.
 * `?c=` is the conversation, `&t=` an open thread, `&m=` a message to jump to.
 */
export default function ChatPage() {
  const params = useSearchParams();
  const router = useRouter();
  // `?v=` opens a voice channel or call in the main area instead of a conversation.
  const voiceId = params.get("v");
  // `?saved=1` opens the viewer's saved messages.
  const savedView = !voiceId && params.get("saved") === "1";
  const channelId = voiceId || savedView ? null : params.get("c");
  const threadId = channelId ? params.get("t") : null;
  const messageId = channelId ? params.get("m") : null;
  const { viewer } = useViewer();
  const { refreshUnread } = useShell();
  const isDesktop = useIsDesktop();
  // Fetch the message editor while the browser is idle, so it is ready before the first click.
  useEffect(() => prefetchChatEditorWhenIdle(), []);
  // Reloads (after a rename, a move, a new channel) keep the list on screen: no skeleton, so the sidebar never blanks.
  const channels = useResource(() => api.chat.channels(), [], { keepOnReload: true });
  const [dialog, setDialog] = useState<"channel" | "message" | null>(null);
  const pushedThread = useRef(false);

  const me = useMemo<ChatPerson>(
    () => ({ id: viewer.id, name: viewer.name, role: viewer.role, avatarUrl: viewer.avatarUrl, handle: firstName(viewer.name), presence: "online" }),
    [viewer],
  );

  const order = useMemo(() => (channels.status === "ready" ? sidebarOrder(channels.data).map((c) => c.id) : []), [channels.status, channels.data]);

  // Wide screens always show a conversation: the last one, or the first in the list.
  useEffect(() => {
    if (channelId || voiceId || savedView || !isDesktop || channels.status !== "ready") return;
    const last = readLast();
    const target = order.find((id) => id === last) ?? order[0];
    if (target) router.replace(chatHref(target), { scroll: false });
  }, [channelId, voiceId, savedView, isDesktop, channels.status, order, router]);

  useEffect(() => {
    if (channelId) writeLast(channelId);
  }, [channelId]);

  const openThread = useCallback(
    (rootId: string, focus?: string) => {
      if (!channelId) return;
      const href = chatHref(channelId, { thread: rootId, message: focus });
      // Switching from one thread to another replaces it, so Back and Escape return to the conversation.
      if (threadId) {
        router.replace(href, { scroll: false });
        return;
      }
      pushedThread.current = true;
      router.push(href, { scroll: false });
    },
    [channelId, threadId, router],
  );

  const closeThread = useCallback(() => {
    if (!channelId) return;
    if (pushedThread.current) {
      pushedThread.current = false;
      router.back();
    } else {
      router.replace(chatHref(channelId), { scroll: false });
    }
  }, [channelId, router]);

  // Alt+Up and Alt+Down switch conversations; Escape closes the thread.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      if (event.altKey && !event.ctrlKey && !event.metaKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
        if (isModalOpen()) return;
        const next = adjacentChannel(order, channelId, event.key === "ArrowDown" ? 1 : -1);
        if (!next) return;
        event.preventDefault();
        pushedThread.current = false;
        router.push(chatHref(next), { scroll: false });
        return;
      }
      if (event.key === "Escape" && threadId && !isModalOpen()) {
        const target = event.target as HTMLElement | null;
        if (target?.closest('[role="dialog"], [role="menu"], [role="listbox"]')) return;
        event.preventDefault();
        closeThread();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [order, channelId, threadId, router, closeThread]);

  const setGroups = channels.setData;
  const onSummary = useCallback(
    (update: Partial<ChannelSummary> & { id: string }) => setGroups((g) => patchChannel(g, update)),
    [setGroups],
  );

  const onJumped = useCallback(() => {
    if (channelId) router.replace(chatHref(channelId, { thread: threadId }), { scroll: false });
  }, [channelId, threadId, router]);

  const onOpenHit = useCallback(
    (hit: ChatSearchHit) => {
      const root = hit.message.threadRootId;
      router.push(
        chatHref(hit.channel.id, root ? { thread: root, message: hit.message.id } : { message: hit.message.id }),
        { scroll: false },
      );
    },
    [router],
  );

  // "Add a channel" on a category: the new channel goes into that category, last.
  const [newIn, setNewIn] = useState<string | null>(null);
  const opened = (channel: ChannelSummary) => {
    setDialog(null);
    const target = dialog === "channel" ? newIn : null;
    setNewIn(null);
    if (target && channel.categoryId !== target && channels.status === "ready") {
      const inside = sidebarOrder(channels.data).filter((c) => c.categoryId === target).map((c) => c.id);
      void api.chat
        .placeInCategory(target, { text: [...inside, channel.id], voice: [] })
        .catch(() => undefined)
        .finally(channels.reload);
    } else channels.reload();
    router.push(chatHref(channel.id), { scroll: false });
  };

  if (channels.status === "error") {
    return (
      <>
        <PageHeader title="Chat" />
        <PageError error={channels.error} onRetry={channels.reload} title="Could not load your conversations" />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Chat" compact />
      <div
        className={cx(
          "-mx-4 -mt-6 -mb-28 flex min-h-0 overflow-hidden sm:-mx-6 md:-mx-8 md:-mt-8 md:-mb-10",
          // Standard from 768px: the 56px top bar plus the floating frame's 10px gap above and below (v4/frame.css).
          "[--chat-top:52px] fui:[--chat-top:48px] standard:md:[--chat-top:76px] [--chat-bottom:calc(57px+env(safe-area-inset-bottom))] md:[--chat-bottom:0px]",
          "h-[calc(100dvh-var(--chat-top)-var(--chat-bottom))]",
        )}
      >
        <div
          className={cx(
            "min-h-0 w-full flex-col bg-surface md:flex md:w-[260px] md:shrink-0 md:border-r md:border-separator lg:w-[280px]",
            channelId || voiceId || savedView ? "hidden" : "flex",
          )}
        >
          {channels.status === "loading" ? (
            <ChannelListSkeleton />
          ) : (
            <ChannelList
              groups={channels.data}
              activeId={channelId}
              activeVoiceId={voiceId}
              savedActive={savedView}
              onNewChannel={(categoryId) => {
                setNewIn(categoryId ?? null);
                setDialog("channel");
              }}
              onChanged={channels.reload}
              onNewMessage={() => setDialog("message")}
            />
          )}
        </div>

        <div className={cx("relative min-h-0 min-w-0 flex-1 md:flex", channelId || voiceId || savedView ? "flex" : "hidden")}>
          {savedView ? (
            <SavedMessages onBack={isDesktop ? undefined : () => router.push(chatHref(null), { scroll: false })} />
          ) : voiceId ? (
            <VoiceRoomView key={voiceId} roomId={voiceId} autoJoin={params.get("join") === "1"} onBack={isDesktop ? undefined : () => router.push(chatHref(null), { scroll: false })} />
          ) : channelId ? (
            <Conversation
              key={channelId}
              channelId={channelId}
              viewer={me}
              threadId={threadId}
              jumpTo={threadId ? null : messageId}
              threadFocus={threadId ? messageId : null}
              onOpenThread={openThread}
              onCloseThread={closeThread}
              onJumped={onJumped}
              onOpenHit={onOpenHit}
              onSummary={onSummary}
              onRead={refreshUnread}
              onDeleted={() => {
                channels.reload();
                refreshUnread();
                router.push(chatHref(null), { scroll: false });
              }}
            />
          ) : channels.status === "ready" && order.length === 0 ? (
            <div className="flex flex-1 items-start justify-center p-6 pt-16">
              <EmptyState
                icon={MessageSquare}
                title="No conversation open"
                headingLevel={2}
                action={
                  <Button variant="solid" icon={MessageSquare} onClick={() => setDialog("message")}>
                    New message
                  </Button>
                }
              >
                Start a message with anyone at Company or Lab. Project channels appear when you join a project.
              </EmptyState>
            </div>
          ) : null}
        </div>
      </div>

      <NewMessageDialog open={dialog === "message"} onClose={() => setDialog(null)} onOpened={opened} />
      {channels.status === "ready" && channels.data.canCreateChannel && (
        <NewChannelDialog
          open={dialog === "channel"}
          onClose={() => {
            setDialog(null);
            setNewIn(null);
          }}
          onCreated={opened}
        />
      )}
    </>
  );
}

function ChannelListSkeleton() {
  return (
    <LoadingRegion label="Loading conversations" className="flex flex-col gap-3 p-3">
      <Skeleton height={36} />
      <Skeleton height={30} />
      {[0, 1].map((section) => (
        <div key={section} className="flex flex-col gap-3 pt-3">
          <Skeleton width={90} height={12} />
          {[70, 55, 80, 60].map((w, i) => (
            <div key={i} className="flex items-center gap-2.5 px-2">
              <Skeleton shape="tile" width={18} />
              <Skeleton width={`${w}%`} />
            </div>
          ))}
        </div>
      ))}
    </LoadingRegion>
  );
}
