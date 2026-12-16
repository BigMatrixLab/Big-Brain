"use client";

import { useState } from "react";
import { MessageSquare } from "lucide-react";
import { FEEDBACK_KINDS, FEEDBACK_KIND_WORD, FEEDBACK_PROJECT_NAME, feedbackBody, type FeedbackKind } from "@big-brain/validation";
import { Button, Checkbox, Modal, Radio, RadioGroup, TextArea, TextField, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useShell } from "./shell-context";

const KIND_HINT: Record<FeedbackKind, string> = {
  bug: "Something is broken or looks wrong",
  idea: "Something that would make Big Brain better",
  other: "Anything else",
};

/**
 * "Send feedback": each one becomes a card in the To do lane of the development project, so the team sees it
 * where it already works. Opened from the Help menu and the phone More sheet.
 */
export function FeedbackDialog() {
  const { overlay, close } = useShell();
  const open = overlay === "feedback";
  return <Modal open={open} onClose={close} title="Send feedback" icon={MessageSquare} className="w-[520px]">{open ? <FeedbackForm onDone={close} /> : null}</Modal>;
}

/** The form is its own component, so it starts empty each time the dialog opens. */
function FeedbackForm({ onDone }: { onDone: () => void }) {
  const { toast } = useToast();
  const [kind, setKind] = useState<FeedbackKind>("bug");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [withPage, setWithPage] = useState(true);
  const [titleError, setTitleError] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const validTitle = (value: string) => {
    const parsed = feedbackBody.shape.title.safeParse(value);
    return parsed.success ? undefined : parsed.error.issues[0]?.message;
  };

  const send = async () => {
    const problem = validTitle(title);
    setTitleError(problem);
    if (problem) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.feedback.send({ kind, title: title.trim(), details: details.trim(), ...(withPage ? { page: `${window.location.pathname}${window.location.search}` } : {}) });
      toast({ title: "Thanks. Your feedback is in the development to-do list.", tone: "success" });
      onDone();
    } catch (e) {
      // The text stays, so nothing is lost.
      setError(e instanceof Error && e.message ? e.message : "Your feedback was not sent. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <p className="bb-muted m-0 type-ui">It goes to the team as a card in {FEEDBACK_PROJECT_NAME}.</p>
      <RadioGroup legend="What is it?" value={kind} onValueChange={(v) => setKind(v as FeedbackKind)}>
        {FEEDBACK_KINDS.map((k) => (
          <Radio key={k} value={k} label={FEEDBACK_KIND_WORD[k]} description={KIND_HINT[k]} />
        ))}
      </RadioGroup>
      <TextField
        label="Title"
        value={title}
        onValueChange={(v) => {
          setTitle(v);
          if (titleError) setTitleError(validTitle(v));
        }}
        onBlur={() => title !== "" && setTitleError(validTitle(title))}
        error={titleError}
        maxLength={120}
        data-autofocus
      />
      <TextArea label="Details (optional)" value={details} onValueChange={setDetails} rows={5} maxRows={10} limit={4000} placeholder="What happened, what you expected, and the steps to see it." />
      <Checkbox label="Include the page I am on" checked={withPage} onChange={() => setWithPage((v) => !v)} />
      {error ? (
        <p className="bb-field__error m-0" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="solid" busy={busy} busyLabel="Sending...">
          Send feedback
        </Button>
      </div>
    </form>
  );
}
