"use client";

import { useState } from "react";
import type { ChannelDetail, ChannelSummary, ChatMessagePage, ChatNotifyLevel } from "@big-brain/types";
import { useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { mergeRecords } from "../lib/chat-view";

interface ConversationSettingsOptions {
  channelId: string;
  detail: ChannelDetail;
  title: string;
  setDetail: (update: ChannelDetail | ((current: ChannelDetail) => ChannelDetail)) => void;
  setPage: (update: ChatMessagePage | ((current: ChatMessagePage) => ChatMessagePage)) => void;
  onSummary: (update: Partial<ChannelSummary> & { id: string }) => void;
  /** Called once the channel is archived or restored, to close the confirm dialog. */
  onArchivedChanged: () => void;
}

/** Mute, Clear clutter, and archive or restore for the open conversation, each with a toast and Undo. */
export function useConversationSettings({
  channelId,
  detail,
  title,
  setDetail,
  setPage,
  onSummary,
  onArchivedChanged,
}: ConversationSettingsOptions) {
  const { toast } = useToast();
  const [archiving, setArchiving] = useState(false);

  const toggleMute = () => {
    const muted = !detail.muted;
    api.chat
      .mute(channelId, muted)
      .then((summary) => {
        setDetail((d) => ({ ...d, muted: summary.muted }));
        onSummary({ id: channelId, muted: summary.muted });
        toast({
          title: muted ? `${title} muted` : `${title} unmuted`,
          description: muted ? "No badge or push for new messages here." : undefined,
          onUndo: () => {
            api.chat
              .mute(channelId, !muted)
              .then((s) => {
                setDetail((d) => ({ ...d, muted: s.muted }));
                onSummary({ id: channelId, muted: s.muted });
              })
              .catch(() => undefined);
          },
        });
      })
      .catch((e: unknown) => toast({ tone: "danger", title: "Could not change notifications", description: e instanceof Error ? e.message : undefined }));
  };

  const setNotifyLevel = (level: ChatNotifyLevel) => {
    const previous = detail.notifyLevel;
    api.chat
      .setNotifyLevel(channelId, level)
      .then((summary) => {
        setDetail((d) => ({ ...d, muted: summary.muted, notifyLevel: summary.notifyLevel }));
        onSummary({ id: channelId, muted: summary.muted, notifyLevel: summary.notifyLevel });
        toast({
          title: level === "all" ? `Notifying for all messages in ${title}` : level === "mentions" ? `Notifying for mentions only in ${title}` : `${title} muted`,
          onUndo: () => {
            api.chat
              .setNotifyLevel(channelId, previous)
              .then((s) => {
                setDetail((d) => ({ ...d, muted: s.muted, notifyLevel: s.notifyLevel }));
                onSummary({ id: channelId, muted: s.muted, notifyLevel: s.notifyLevel });
              })
              .catch(() => undefined);
          },
        });
      })
      .catch((e: unknown) => toast({ tone: "danger", title: "Could not change notifications", description: e instanceof Error ? e.message : undefined }));
  };

  const toggleClutter = () => {
    const on = !detail.clearClutter;
    api.chat
      .clearClutter(channelId, on)
      .then((r) => {
        setDetail((d) => ({ ...d, clearClutter: r.clearClutter }));
        toast({
          title: on ? "Clear clutter is on" : "Clear clutter is off",
          description: on ? "Join notices, bot posts, GIFs, sounds and emoji-only messages are hidden for you here." : undefined,
        });
      })
      .catch((e: unknown) => toast({ tone: "danger", title: "Could not change Clear clutter", description: e instanceof Error ? e.message : undefined }));
  };

  /** Superadmins: archive (read-only, nothing deleted) or restore a company or private channel. */
  const applyArchived = (summary: ChannelSummary) => {
    const update = { archived: summary.archived, canPost: summary.canPost, postRestriction: summary.postRestriction };
    setDetail((d) => ({ ...d, ...update }));
    onSummary({ id: channelId, ...update });
    // The change leaves a system line ("Tanvir Hasan archived #random") as the newest message.
    api.chat
      .messages(channelId)
      .then((latest) => setPage((p) => ({ ...p, items: mergeRecords(p.items, latest.items) })))
      .catch(() => undefined);
  };

  const changeArchived = async (archived: boolean) => {
    setArchiving(true);
    try {
      applyArchived(await api.chat.setArchived(channelId, archived));
      onArchivedChanged();
      toast({
        title: archived ? `${title} archived` : `${title} restored`,
        description: archived ? "It is read-only now. Nothing was deleted, and it stays in search." : "Members can post here again.",
        onUndo: () => {
          api.chat
            .setArchived(channelId, !archived)
            .then(applyArchived)
            .catch((e: unknown) => toast({ tone: "danger", title: "Could not undo", description: e instanceof Error ? e.message : undefined }));
        },
      });
    } catch (e) {
      toast({ tone: "danger", title: archived ? "Channel not archived" : "Channel not restored", description: e instanceof Error ? e.message : undefined });
    } finally {
      setArchiving(false);
    }
  };

  return { toggleMute, setNotifyLevel, toggleClutter, changeArchived, archiving };
}
