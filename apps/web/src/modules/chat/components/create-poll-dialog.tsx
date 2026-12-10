"use client";

import { useState } from "react";
import { BarChart3, Plus, X } from "lucide-react";
import type { SendPollInput } from "@big-brain/types";
import { Button, IconButton, Modal, Select, Switch, TextField } from "@big-brain/ui";

const MAX_OPTIONS = 10;

const DURATIONS = [
  { value: "15", label: "15 minutes" },
  { value: "60", label: "1 hour" },
  { value: "360", label: "6 hours" },
  { value: "1440", label: "1 day" },
  { value: "4320", label: "3 days" },
  { value: "10080", label: "1 week" },
];

/** The poll form: a question, 2 to 10 options, one or many answers, and an optional closing time. */
export function CreatePollDialog({ open, onClose, onCreate }: { open: boolean; onClose: () => void; onCreate: (poll: SendPollInput) => void | Promise<void> }) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState(["", ""]);
  const [multiple, setMultiple] = useState(false);
  const [timed, setTimed] = useState(false);
  const [duration, setDuration] = useState("1440");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const reset = () => {
    setQuestion("");
    setOptions(["", ""]);
    setMultiple(false);
    setTimed(false);
    setDuration("1440");
    setProblem(null);
  };
  const close = () => {
    reset();
    onClose();
  };

  const filled = options.map((o) => o.trim()).filter(Boolean);
  const ready = question.trim() !== "" && filled.length >= 2 && new Set(filled.map((o) => o.toLowerCase())).size === filled.length;

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await onCreate({ question: question.trim(), options: filled, multiple, durationMinutes: timed ? Number(duration) : null });
      reset();
      onClose();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "Could not post the poll. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Create a poll"
      icon={BarChart3}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button variant="solid" icon={BarChart3} onClick={() => void submit()} disabled={!ready} busy={busy} busyLabel="Posting...">
            Post poll
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <TextField label="Question" value={question} onValueChange={setQuestion} maxLength={200} placeholder="Where should we eat on Thursday?" data-autofocus />
        <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
          <legend className="bb-label mb-1 p-0">Options</legend>
          {options.map((value, i) => (
            <div key={i} className="flex items-end gap-2">
              <TextField
                className="min-w-0 flex-1"
                label={`Option ${i + 1}`}
                value={value}
                maxLength={100}
                onValueChange={(next) => setOptions((list) => list.map((o, j) => (j === i ? next : o)))}
              />
              {options.length > 2 ? (
                <IconButton label={`Remove option ${i + 1}`} icon={X} onClick={() => setOptions((list) => list.filter((_, j) => j !== i))} />
              ) : null}
            </div>
          ))}
          {options.length < MAX_OPTIONS ? (
            <div>
              <Button variant="secondary" size="sm" icon={Plus} onClick={() => setOptions((list) => [...list, ""])}>
                Add option
              </Button>
            </div>
          ) : null}
        </fieldset>
        <Switch label="Allow more than one answer" checked={multiple} onCheckedChange={setMultiple} />
        <Switch label="Close automatically" checked={timed} onCheckedChange={setTimed} />
        {timed ? <Select label="Closes after" options={DURATIONS} value={duration} onChange={(e) => setDuration(e.target.value)} /> : null}
        <p className="bb-muted m-0 text-[13px]">{timed ? "Votes are refused after it closes. You can also end it sooner." : "It stays open until you end it."}</p>
        {problem ? (
          <p className="m-0 text-[13px] text-danger" role="alert">
            {problem}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
