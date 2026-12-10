"use client";

import { useState } from "react";
import { AlarmClock } from "lucide-react";
import type { ChatMessageRecord } from "@big-brain/types";
import { Button, DateField, Modal, Radio, RadioGroup, TextField, useToast } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { REMINDER_PICKS, customReminderTime, reminderProblem, reminderTime, type ReminderPick } from "../lib/reminder-times";

/** Choose when to be reminded about one message. The reminder arrives as a notification with a link back to it. */
export function ReminderDialog({ record, note, onClose }: { record: ChatMessageRecord | null; /** True for a free note (the /remind command) instead of a message. */ note?: boolean; onClose: () => void }) {
  return record || note ? <ReminderBody record={record} onClose={onClose} /> : null;
}

function ReminderBody({ record, onClose }: { record: ChatMessageRecord | null; onClose: () => void }) {
  const [text, setText] = useState("");
  const { toast } = useToast();
  const [pick, setPick] = useState<ReminderPick>("1h");
  const [day, setDay] = useState("");
  const [time, setTime] = useState("09:00");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    const now = Date.now();
    const remindAt = pick === "custom" ? customReminderTime(day, time) : reminderTime(pick, now);
    const issue = reminderProblem(remindAt, now);
    setProblem(issue);
    if (issue || !remindAt) return;
    if (!record && !text.trim()) {
      setProblem("Write what to be reminded about.");
      return;
    }
    setBusy(true);
    try {
      await api.chat.createReminder(record ? { messageId: record.id, remindAt } : { note: text.trim(), remindAt });
      toast({ title: "Reminder set. Find it under Saved in Chat.", tone: "success" });
      onClose();
    } catch {
      toast({ title: "Could not set the reminder. Check your connection and try again.", tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={record ? "Remind me about this message" : "Remind me"}
      icon={AlarmClock}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="solid" icon={AlarmClock} busy={busy} busyLabel="Setting..." onClick={() => void submit()}>
            Set reminder
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {record ? (
          <p className="bb-muted m-0 line-clamp-2 text-[13px]">
            {record.author?.name}: {record.text || "Message"}
          </p>
        ) : (
          <TextField label="Remind me about" value={text} onValueChange={setText} maxLength={200} autoFocus />
        )}
        <RadioGroup legend="Remind me" value={pick} onValueChange={(v) => setPick(v as ReminderPick)}>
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
      </div>
    </Modal>
  );
}
