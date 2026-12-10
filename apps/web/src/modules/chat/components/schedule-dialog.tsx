"use client";

import { useState } from "react";
import { Clock } from "lucide-react";
import { Button, DateField, Modal, Radio, RadioGroup, TextArea, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { REMINDER_PICKS, customReminderTime, reminderProblem, reminderTime, type ReminderPick } from "../lib/reminder-times";

/** /schedule: write a text message now and have it posted later, as you, by the 5 minute job. */
export function ScheduleDialog({ open, channelId, channelName, onClose }: { open: boolean; channelId: string; channelName: string; onClose: () => void }) {
  // Remounted on each open so the fields start empty.
  return open ? <ScheduleBody channelId={channelId} channelName={channelName} onClose={onClose} /> : null;
}

function ScheduleBody({ channelId, channelName, onClose }: { channelId: string; channelName: string; onClose: () => void }) {
  const { toast } = useToast();
  const [text, setText] = useState("");
  const [pick, setPick] = useState<ReminderPick>("1h");
  const [day, setDay] = useState("");
  const [time, setTime] = useState("09:00");
  const [textError, setTextError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    const now = Date.now();
    const sendAt = pick === "custom" ? customReminderTime(day, time) : reminderTime(pick, now);
    const issue = reminderProblem(sendAt, now);
    const missing = text.trim() ? null : "Write the message to send.";
    setProblem(issue);
    setTextError(missing);
    if (issue || missing || !sendAt) return;
    setBusy(true);
    try {
      await api.chat.schedule(channelId, { text, sendAt });
      toast({ title: "Scheduled. Find it under Saved in Chat, where you can cancel it.", tone: "success" });
      onClose();
    } catch {
      toast({ title: "Could not schedule the message. Check your connection and try again.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Schedule a message in ${channelName}`}
      icon={Clock}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={Clock} busy={busy} busyLabel="Scheduling..." onClick={() => void submit()}>
            Schedule message
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <TextArea label="Message" value={text} onValueChange={setText} limit={4000} error={textError ?? undefined} autoFocus />
        <RadioGroup legend="Send" value={pick} onValueChange={(v) => setPick(v as ReminderPick)}>
          {REMINDER_PICKS.map((p) => (
            <Radio key={p.id} value={p.id} label={p.label} />
          ))}
        </RadioGroup>
        {pick === "custom" ? (
          <div className="flex flex-wrap gap-3">
            <DateField label="Date" value={day} onValueChange={setDay} />
            <DateField label="Time (Dhaka)" type="time" value={time} onValueChange={setTime} />
          </div>
        ) : null}
        {problem ? (
          <p className="m-0 text-[13px] text-danger" role="alert">
            {problem}
          </p>
        ) : null}
        <p className="bb-muted m-0 text-[13px]">Text only. It is posted as you within 5 minutes of the time. Only you can see it until then.</p>
      </div>
    </Modal>
  );
}
