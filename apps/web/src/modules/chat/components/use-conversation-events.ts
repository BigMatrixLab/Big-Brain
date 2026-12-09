"use client";

import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { ChatEvent, ChatMessagePage, ChatMessageRecord, ChatPerson } from "@big-brain/types";
import { api } from "@/shared/api/client";

interface ConversationEventsOptions {
  channelId: string;
  setPage: (update: ChatMessagePage | ((current: ChatMessagePage) => ChatMessagePage)) => void;
  setTyping: Dispatch<SetStateAction<ChatPerson[]>>;
  setNewBelow: Dispatch<SetStateAction<number>>;
  /** Whether the log is following the newest message. */
  stick: MutableRefObject<boolean>;
  /** The latest callbacks, read when an event arrives. */
  live: MutableRefObject<{ markRead: () => void; upsert: (record: ChatMessageRecord) => void; viewerId: string; onLiveClip?: (record: ChatMessageRecord) => void }>;
}

/** Live events for the open conversation: typing, new and changed messages, and thread reply counts. */
export function useConversationEvents({ channelId, setPage, setTyping, setNewBelow, stick, live }: ConversationEventsOptions) {
  useEffect(() => {
    const timers = new Map<string, number>();
    const stop = api.chat.subscribe(channelId, (event: ChatEvent) => {
      if (event.type === "typing") {
        const { person } = event;
        window.clearTimeout(timers.get(person.id));
        setTyping((list) => (event.typing ? [...list.filter((p) => p.id !== person.id), person] : list.filter((p) => p.id !== person.id)));
        if (event.typing) {
          timers.set(
            person.id,
            window.setTimeout(() => setTyping((list) => list.filter((p) => p.id !== person.id)), 8000),
          );
        }
        return;
      }
      const record = event.message;
      if (record.threadRootId && !record.alsoInChannel) {
        setPage((p) => ({
          ...p,
          items: p.items.map((m) =>
            m.id === record.threadRootId ? { ...m, replyCount: m.replyCount + 1, lastReplyAt: record.createdAt } : m,
          ),
        }));
        return;
      }
      // Decide autoplay before the row mounts: only a clip that arrives live may play itself.
      if (event.type === "message") live.current.onLiveClip?.(record);
      live.current.upsert(record);
      if (event.type === "message" && record.author?.id !== live.current.viewerId) {
        if (stick.current && document.visibilityState === "visible") live.current.markRead();
        else setNewBelow((n) => n + 1);
      }
    });
    return () => {
      stop();
      timers.forEach((t) => window.clearTimeout(t));
    };
    // The state setters and refs are stable; resubscribe only for a new conversation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId, setPage]);
}
