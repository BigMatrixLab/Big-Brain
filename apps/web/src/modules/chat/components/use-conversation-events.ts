"use client";

import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from "react";
import type { ChatEvent, ChatMessagePage, ChatMessageRecord, ChatPerson } from "@big-brain/types";
import { api } from "@/shared/api/client";

interface LiveCallbacks {
  markRead: () => void;
  upsert: (record: ChatMessageRecord) => void;
  viewerId: string;
  onLiveClip?: (record: ChatMessageRecord) => void;
  /** Someone else read the channel up to this time. */
  onRead: (personId: string, at: string) => void;
  /** The connection came back: load what was missed. */
  onReconnected: () => void;
}

interface ConversationEventsOptions {
  channelId: string;
  setPage: (update: ChatMessagePage | ((current: ChatMessagePage) => ChatMessagePage)) => void;
  setTyping: Dispatch<SetStateAction<ChatPerson[]>>;
  setNewBelow: Dispatch<SetStateAction<number>>;
  /** Whether the log is following the newest message. */
  stick: MutableRefObject<boolean>;
  /** The latest callbacks, read when an event arrives. */
  live: MutableRefObject<LiveCallbacks>;
  /** The open thread, if any: it takes the events that are about it. */
  thread: MutableRefObject<((event: ChatEvent) => void) | null>;
}

/** Live events for the open conversation: typing, new and changed messages, who has read how far, and thread reply counts. */
export function useConversationEvents({ channelId, setPage, setTyping, setNewBelow, stick, live, thread }: ConversationEventsOptions) {
  useEffect(() => {
    const timers = new Map<string, number>();
    // A message arrived while the tab was in the background: it is read when the person comes back to it.
    let waiting = false;
    const stop = api.chat.subscribe(channelId, (event: ChatEvent) => {
      thread.current?.(event);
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
      if (event.type === "read") {
        if (event.threadRootId === null) live.current.onRead(event.personId, event.at);
        return;
      }
      if (event.type === "reconnected") {
        live.current.onReconnected();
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
        // Whoever writes has read everything before it.
        if (record.author && !record.bot) live.current.onRead(record.author.id, record.createdAt);
        if (stick.current && document.visibilityState === "visible") live.current.markRead();
        else {
          waiting = waiting || document.visibilityState !== "visible";
          setNewBelow((n) => n + 1);
        }
      }
    });
    const onVisible = () => {
      if (document.visibilityState !== "visible" || !waiting) return;
      waiting = false;
      if (!stick.current) return;
      setNewBelow(0);
      live.current.markRead();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisible);
      timers.forEach((t) => window.clearTimeout(t));
    };
    // The state setters and refs are stable; resubscribe only for a new conversation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelId, setPage]);
}
