"use client";

import { useState } from "react";
import { Columns3, RotateCcw } from "lucide-react";
import type { ChatMessageRecord } from "@big-brain/types";
import { Alert, Button, Modal, Note, Select, Skeleton, TextArea, TextField, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useRouter } from "next/navigation";
import { CARD_TITLE_MAX, cardDescriptionFromMessage, cardTitleFromMessage } from "../lib/card-from-message";
import { chatHref } from "../lib/chat-view";

export interface CreateCardDialogProps {
  projectId: string;
  channelId: string;
  /** The message the card comes from. Without one (the /card command) the card starts empty and has no source. */
  message?: Pick<ChatMessageRecord, "id" | "text">;
  onClose: () => void;
}

/** A project's first board and its lanes, for choosing where the card goes. */
function useBoard(projectId: string) {
  return useResource(async () => {
    const project = await api.projects.get(projectId);
    const first = project.boards[0];
    return first ? await api.projects.board(first.id) : null;
  }, [projectId]);
}

/** "Create card" from a message: title and description filled in, pick a lane, save. */
export function CreateCardDialog({ projectId, channelId, message, onClose }: CreateCardDialogProps) {
  const router = useRouter();
  const { toast } = useToast();
  const board = useBoard(projectId);
  const [title, setTitle] = useState(() => (message ? cardTitleFromMessage(message.text) : ""));
  const [description, setDescription] = useState(() =>
    message ? cardDescriptionFromMessage(message.text, `${window.location.origin}${chatHref(channelId, { message: message.id })}`) : "",
  );
  const [laneId, setLaneId] = useState("");
  const [titleError, setTitleError] = useState<string | undefined>();

  const data = board.status === "ready" ? board.data : null;
  const lanes = data?.lanes ?? [];
  const lane = lanes.find((l) => l.id === laneId) ?? lanes.find((l) => !l.done) ?? lanes[0];

  const [create, state] = useAction(async () => {
    if (!data || !lane) throw new Error("Choose a lane first.");
    return api.projects.createCard(data.id, {
      laneId: lane.id,
      title: title.trim(),
      description,
      ...(message ? { source: { conversationId: channelId, messageId: message.id } } : {}),
    });
  });

  const submit = async () => {
    if (!title.trim()) {
      setTitleError("Type a title for the card.");
      return;
    }
    const card = await create();
    if (!card) return;
    onClose();
    toast({
      title: `Card ${card.ref} created`,
      description: card.title,
      action: { label: "Open card", onClick: () => router.push(routes.board(projectId, card.ref)) },
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={message ? "Create card from message" : "Create card"}
      icon={Columns3}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" busy={state.busy} busyLabel="Creating" disabled={!data || lanes.length === 0} onClick={() => void submit()}>
            Create card
          </Button>
        </>
      }
    >
      {board.status === "loading" ? (
        <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading the board">
          <Skeleton height={36} />
          <Skeleton height={36} />
          <Skeleton height={96} />
        </div>
      ) : board.status === "error" ? (
        <Alert
          tone="danger"
          title="Could not load the board"
          actions={
            <Button size="sm" icon={RotateCcw} onClick={board.reload}>
              Retry
            </Button>
          }
        >
          {board.error.message}
        </Alert>
      ) : !data ? (
        <Note size="body">This project has no board yet, so there is nowhere to add a card.</Note>
      ) : (
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {state.error && <Alert tone="danger" title="Could not create the card">{state.error.message}</Alert>}
          <TextField
            label="Title"
            value={title}
            onValueChange={(v) => {
              setTitle(v);
              if (titleError && v.trim()) setTitleError(undefined);
            }}
            maxLength={CARD_TITLE_MAX}
            error={titleError}
            autoComplete="off"
            data-autofocus
          />
          <Select
            label="Lane"
            value={lane?.id ?? ""}
            options={lanes.map((l) => ({ value: l.id, label: l.name }))}
            onChange={(e) => setLaneId(e.target.value)}
          />
          <TextArea label="Description" value={description} rows={5} maxRows={10} limit={10_000} onValueChange={setDescription} />
        </form>
      )}
    </Modal>
  );
}
