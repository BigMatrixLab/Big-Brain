"use client";

import { useEffect, useState } from "react";
import { Hash, Lock, MessageSquare, RotateCcw } from "lucide-react";
import type { ChannelSummary } from "@big-brain/types";
import { Alert, Button, Modal, Radio, RadioGroup, Skeleton, SkeletonItem, TextField } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction, useResource } from "@/shared/data/use-resource";
import { channelNameProblem } from "../lib/chat-view";
import { PeoplePicker } from "./people-picker";

function PeopleLoading() {
  return (
    <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading people">
      <Skeleton height={36} />
      {[0, 1, 2, 3].map((i) => (
        <SkeletonItem key={i} leading="avatar" />
      ))}
    </div>
  );
}

function usePeople(open: boolean) {
  return useResource(() => (open ? api.chat.people() : Promise.resolve([])), [open]);
}

export interface NewMessageDialogProps {
  open: boolean;
  onClose: () => void;
  onOpened: (channel: ChannelSummary) => void;
}

/** "New message": pick one person for a DM, or up to eight for a group message. */
export function NewMessageDialog({ open, onClose, onOpened }: NewMessageDialogProps) {
  const people = usePeople(open);
  const [selected, setSelected] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [start, state] = useAction((ids: string[]) => api.chat.startDm(ids));

  useEffect(() => {
    if (open) {
      setSelected([]);
      setProblem(null);
      state.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async () => {
    if (selected.length === 0) {
      setProblem("Pick at least one person to message.");
      return;
    }
    const channel = await start(selected);
    if (channel) onOpened(channel);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New message"
      icon={MessageSquare}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" busy={state.busy} busyLabel="Opening" onClick={() => void submit()} disabled={people.status !== "ready"}>
            {selected.length > 1 ? "Start group message" : "Start message"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {state.error && <Alert tone="danger" title="Could not open the conversation">{state.error.message}</Alert>}
        {people.status === "loading" && <PeopleLoading />}
        {people.status === "error" && (
          <Alert
            tone="danger"
            title="Could not load people"
            actions={
              <Button size="sm" icon={RotateCcw} onClick={people.reload}>
                Retry
              </Button>
            }
          >
            {people.error.message}
          </Alert>
        )}
        {people.status === "ready" &&
          (people.data.length === 0 ? (
            <p className="bb-muted m-0">There is nobody else to message yet. People appear here once they accept their invite.</p>
          ) : (
            <PeoplePicker
              legend="To"
              people={people.data}
              selected={selected}
              max={8}
              error={problem}
              onChange={(ids) => {
                setSelected(ids);
                if (ids.length > 0) setProblem(null);
              }}
            />
          ))}
      </div>
    </Modal>
  );
}

export interface NewChannelDialogProps {
  open: boolean;
  onClose: () => void;
  onCreated: (channel: ChannelSummary) => void;
}

/** "New channel", for Admins and Superadmins: name, topic, public or private, and members for private ones. */
export function NewChannelDialog({ open, onClose, onCreated }: NewChannelDialogProps) {
  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [members, setMembers] = useState<string[]>([]);
  const [nameError, setNameError] = useState<string | undefined>();
  const people = usePeople(open && visibility === "private");
  const [create, state] = useAction(() =>
    api.chat.createChannel({ name: name.trim(), topic: topic.trim() || undefined, private: visibility === "private", memberIds: members }),
  );

  useEffect(() => {
    if (open) {
      setName("");
      setTopic("");
      setVisibility("public");
      setMembers([]);
      setNameError(undefined);
      state.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const submit = async () => {
    const problem = channelNameProblem(name);
    if (problem) {
      setNameError(problem);
      return;
    }
    const channel = await create();
    if (channel) onCreated(channel);
  };

  const serverNameError = state.error && (state.error.code === "conflict" || state.error.details.field === "name") ? state.error.message : undefined;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New channel"
      icon={Hash}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" busy={state.busy} busyLabel="Creating" onClick={() => void submit()}>
            Create channel
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {state.error && !serverNameError && <Alert tone="danger" title="Could not create the channel">{state.error.message}</Alert>}
        <TextField
          label="Name"
          value={name}
          onValueChange={(v) => {
            setName(v.toLowerCase().replace(/\s+/g, "-"));
            if (nameError) setNameError(channelNameProblem(v.toLowerCase().replace(/\s+/g, "-")));
            if (serverNameError) state.reset();
          }}
          icon={Hash}
          placeholder="lab-hiring"
          hint="Lowercase letters, numbers and dashes."
          maxLength={40}
          validate={channelNameProblem}
          error={nameError ?? serverNameError}
          autoComplete="off"
          data-autofocus
        />
        <TextField label="Topic" optional value={topic} onValueChange={setTopic} placeholder="What this channel is for" maxLength={120} />
        <RadioGroup legend="Who can see it" value={visibility} onValueChange={(v) => setVisibility(v as "public" | "private")}>
          <Radio value="public" label="Public" description="Everyone at Solutions and Lab can find and read it." icon={Hash} />
          <Radio value="private" label="Private" description="Only the people you add. Superadmins cannot read it either." icon={Lock} />
        </RadioGroup>
        {visibility === "private" && (
          <>
            {people.status === "loading" && <PeopleLoading />}
            {people.status === "error" && (
              <Alert
                tone="danger"
                title="Could not load people"
                actions={
                  <Button size="sm" icon={RotateCcw} onClick={people.reload}>
                    Retry
                  </Button>
                }
              >
                {people.error.message}
              </Alert>
            )}
            {people.status === "ready" && (
              <PeoplePicker legend="Members" people={people.data} selected={members} onChange={setMembers} />
            )}
          </>
        )}
        <button type="submit" hidden aria-hidden tabIndex={-1} />
      </form>
    </Modal>
  );
}
