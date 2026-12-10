"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import type { ChannelDetail, ChatMessageRecord } from "@big-brain/types";
import { CreateCardDialog } from "./create-card-dialog";

/**
 * "Create card" for messages in a project channel (not in other channels, and not once the
 * project is archived). `onCreateCard` is undefined where the action does not apply, so the menu hides it.
 */
export function useCardFromMessage(detail: Pick<ChannelDetail, "id" | "kind" | "projectId" | "archived">, records: ChatMessageRecord[]) {
  const [target, setTarget] = useState<ChatMessageRecord | null>(null);
  const [blank, setBlank] = useState(false);
  const latest = useRef(records);
  latest.current = records;
  const enabled = detail.kind === "project" && Boolean(detail.projectId) && !detail.archived;

  const open = useCallback((messageId: string) => {
    const record = latest.current.find((r) => r.id === messageId && r.deletedAt === null);
    if (record) setTarget(record);
  }, []);

  const dialog: ReactNode =
    enabled && blank && detail.projectId ? (
      <CreateCardDialog key="blank" projectId={detail.projectId} channelId={detail.id} onClose={() => setBlank(false)} />
    ) : enabled && target && detail.projectId ? (
      <CreateCardDialog key={target.id} projectId={detail.projectId} channelId={detail.id} message={target} onClose={() => setTarget(null)} />
    ) : null;

  return { onCreateCard: enabled ? open : undefined, onNewCard: enabled ? () => setBlank(true) : undefined, dialog };
}
