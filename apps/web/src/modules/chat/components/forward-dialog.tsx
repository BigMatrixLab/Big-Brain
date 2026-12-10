"use client";

import { useState } from "react";
import { Hash, Lock, Share2, User } from "lucide-react";
import type { ChannelSummary, ChatMessageRecord } from "@big-brain/types";
import { Button, Modal, Radio, RadioGroup, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { forwardText } from "../lib/forward-text";
import { useResource } from "@/shared/data/use-resource";

/** Choose a conversation and send a copy of one message there. Secret messages are never forwarded. */
export function ForwardDialog({ record, onClose }: { record: ChatMessageRecord | null; onClose: () => void }) {
  // The list loads only while the dialog is open.
  return record ? <ForwardBody record={record} onClose={onClose} /> : null;
}

function ForwardBody({ record, onClose }: { record: ChatMessageRecord; onClose: () => void }) {
  const { toast } = useToast();
  const channels = useResource(() => api.chat.channels(), [record.id]);
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const all: ChannelSummary[] =
    channels.status === "ready" ? [...channels.data.projects, ...channels.data.company, ...channels.data.private, ...channels.data.direct].filter((c) => c.canPost && !c.archived) : [];

  const submit = async () => {
    if (!record || !target || busy) return;
    setBusy(true);
    try {
      await api.chat.send(target, { text: forwardText(record) });
      const name = all.find((c) => c.id === target)?.name ?? "the conversation";
      toast({ title: `Forwarded to ${name}`, tone: "success" });
      setTarget(null);
      onClose();
    } catch {
      toast({ title: "Could not forward the message. Check your connection and try again.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Forward message"
      icon={Share2}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={Share2} disabled={!target} busy={busy} busyLabel="Forwarding..." onClick={() => void submit()}>
            Forward message
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="bb-muted m-0 line-clamp-2 text-[13px]">
          {record.author?.name}: {record.text || "Message"}
        </p>
        {channels.status === "loading" ? <p className="bb-muted m-0 text-[13px]">Loading conversations...</p> : null}
        {channels.status === "error" ? (
          <p className="m-0 text-[13px] text-danger" role="alert">
            Could not load your conversations.{" "}
            <Button size="sm" variant="secondary" onClick={channels.reload}>
              Retry
            </Button>
          </p>
        ) : null}
        <RadioGroup legend="Send to" value={target ?? ""} onValueChange={setTarget} className="max-h-[320px] overflow-y-auto">
          {all.map((c) => {
            const Icon = c.kind === "dm" ? User : c.kind === "private" ? Lock : Hash;
            return (
              <Radio
                key={c.id}
                value={c.id}
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <Icon className="bb-ico" aria-hidden />
                    {c.name}
                  </span>
                }
              />
            );
          })}
        </RadioGroup>
      </div>
    </Modal>
  );
}
