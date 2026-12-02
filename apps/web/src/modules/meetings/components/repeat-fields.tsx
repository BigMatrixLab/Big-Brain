"use client";

import { DateField, Radio, RadioGroup, Select, TextField } from "@big-brain/ui";
import type { DraftErrors, DraftField, MeetingDraft } from "../lib/form";
import { dhakaWeekdayName, type RepeatChoice, type RepeatDraft } from "../lib/recurrence";
import { FIELD_IDS } from "./form-field-ids";

const UNIT_ID = "meeting-repeat-unit";

interface RepeatFieldsProps {
  draft: MeetingDraft;
  errors: DraftErrors;
  onChange: (patch: Partial<RepeatDraft>) => void;
  onCheck: (field: DraftField) => void;
}

/** Repeats: does not repeat, daily, weekly, monthly or custom, and when the series ends. */
export function RepeatFields({ draft, errors, onChange, onCheck }: RepeatFieldsProps) {
  const { repeat } = draft;
  const day = draft.date || "2026-01-01";
  const options: Array<{ value: RepeatChoice; label: string }> = [
    { value: "none", label: "Does not repeat" },
    { value: "daily", label: "Daily" },
    { value: "weekly", label: `Weekly on ${dhakaWeekdayName(`${day}T06:00:00Z`)}` },
    { value: "monthly", label: `Monthly on day ${Number(day.slice(8, 10))}` },
    { value: "custom", label: "Custom" },
  ];
  return (
    <div className="flex flex-col gap-3">
      <Select
        label="Repeats"
        value={repeat.repeat}
        options={options}
        onChange={(e) => onChange({ repeat: e.target.value as RepeatChoice, ...(e.target.value === "custom" && repeat.ends === "never" ? { ends: "after" as const } : {}) })}
      />
      {repeat.repeat === "custom" && (
        <div className="grid grid-cols-2 gap-3">
          <TextField
            id={FIELD_IDS.repeatEvery}
            label="Every"
            inputMode="numeric"
            value={repeat.every}
            error={errors.repeatEvery}
            onValueChange={(v) => onChange({ every: v })}
            onBlur={() => onCheck("repeatEvery")}
          />
          <Select
            id={UNIT_ID}
            label="Unit"
            value={repeat.unit}
            options={[
              { value: "day", label: "days" },
              { value: "week", label: "weeks" },
            ]}
            onChange={(e) => onChange({ unit: e.target.value === "day" ? "day" : "week" })}
          />
        </div>
      )}
      {repeat.repeat !== "none" && (
        <>
          <RadioGroup
            id={FIELD_IDS.repeatEnds}
            legend="Ends"
            orientation="horizontal"
            value={repeat.ends}
            error={errors.repeatEnds}
            onValueChange={(v) => onChange({ ends: v === "on" ? "on" : v === "after" ? "after" : "never" })}
          >
            <Radio value="never" label="Never" disabled={repeat.repeat === "custom"} />
            <Radio value="on" label="On a date" />
            <Radio value="after" label="After a number of meetings" />
          </RadioGroup>
          {repeat.ends === "on" && (
            <DateField
              id={FIELD_IDS.repeatUntil}
              label="Last meeting on or before"
              value={repeat.until}
              min={draft.date || undefined}
              error={errors.repeatUntil}
              onValueChange={(v) => onChange({ until: v })}
              onBlur={() => onCheck("repeatUntil")}
            />
          )}
          {repeat.ends === "after" && (
            <TextField
              id={FIELD_IDS.repeatCount}
              label="Number of meetings"
              inputMode="numeric"
              placeholder="6"
              value={repeat.count}
              error={errors.repeatCount}
              onValueChange={(v) => onChange({ count: v })}
              onBlur={() => onCheck("repeatCount")}
            />
          )}
        </>
      )}
    </div>
  );
}
