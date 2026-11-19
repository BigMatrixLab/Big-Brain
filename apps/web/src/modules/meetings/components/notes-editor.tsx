"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { MeetingNotes } from "@big-brain/types";
import { displayDayKey, formatShortDate, formatTime } from "@big-brain/shared";
import { Button, TextArea } from "@big-brain/ui";
import { api } from "@/shared/api/client";

const SAVE_AFTER_MS = 800;
export const NOTES_LIMIT = 20_000;

type SaveState = { kind: "idle" } | { kind: "saving" } | { kind: "saved"; at: string } | { kind: "error"; message: string };

function editedLine(notes: MeetingNotes): string | null {
  if (!notes.updatedAt) return null;
  const day = displayDayKey(notes.updatedAt) === displayDayKey(Date.now()) ? "today" : formatShortDate(notes.updatedAt);
  const who = notes.updatedBy ? ` by ${notes.updatedBy.name}` : "";
  return `Last edited ${day} at ${formatTime(notes.updatedAt)}${who}.`;
}

export interface NotesEditorProps {
  meetingId: string;
  notes: MeetingNotes;
  canEdit: boolean;
  onSaved?: (notes: MeetingNotes) => void;
}

/**
 * Meeting notes. The organiser (and the project Lead and Admins) edit them; changes save a moment after
 * typing stops and when the field loses focus ("Saved 10:41"). A failed save
 * keeps the text and says so, with Retry. Invitees and project members read them.
 */
export function NotesEditor({ meetingId, notes, canEdit, onSaved }: NotesEditorProps) {
  const [text, setText] = useState(notes.text);
  const [state, setState] = useState<SaveState>({ kind: "idle" });
  const savedText = useRef(notes.text);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const latest = useRef(text);
  latest.current = text;

  const save = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (inFlight.current) await inFlight.current;
    const value = latest.current;
    if (value === savedText.current) return;
    if (value.length > NOTES_LIMIT) {
      const over = (value.length - NOTES_LIMIT).toLocaleString("en-GB");
      setState({ kind: "error", message: `The notes are too long. Remove ${over} characters to save them.` });
      return;
    }
    setState({ kind: "saving" });
    const run = api.meetings
      .saveNotes(meetingId, value)
      .then((result) => {
        savedText.current = value;
        setState(latest.current === value ? { kind: "saved", at: result.updatedAt ?? new Date().toISOString() } : { kind: "saving" });
        onSaved?.(result);
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Something went wrong.";
        setState({ kind: "error", message });
      });
    inFlight.current = run;
    await run;
    inFlight.current = null;
  }, [meetingId, onSaved]);

  const change = (value: string) => {
    setText(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(), SAVE_AFTER_MS);
  };

  // Save what is left when leaving the page; warn while a save is pending.
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (latest.current !== savedText.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (timer.current) {
        clearTimeout(timer.current);
        if (latest.current !== savedText.current) void api.meetings.saveNotes(meetingId, latest.current).catch(() => undefined);
      }
    };
  }, [meetingId]);

  if (!canEdit) {
    return notes.text.trim() ? (
      <div className="flex flex-col gap-2">
        <p className="m-0 whitespace-pre-wrap type-body text-text">{notes.text}</p>
        {editedLine(notes) && <p className="bb-muted m-0 type-meta">{editedLine(notes)}</p>}
      </div>
    ) : (
      <p className="bb-muted m-0 type-ui">No notes yet. The organiser writes them during or after the meeting.</p>
    );
  }

  const hint =
    state.kind === "idle"
      ? (editedLine(notes) ?? "Invitees can read these. Changes save as you type.")
      : state.kind === "saving"
        ? "Saving..."
        : undefined;

  return (
    <div className="flex flex-col gap-2">
      <TextArea
        label="Meeting notes"
        placeholder="Decisions, open questions and what was agreed"
        hint={hint}
        hintIcon={state.kind === "saving" ? null : undefined}
        saved={state.kind === "saved" ? `Saved ${formatTime(state.at)}` : undefined}
        rows={6}
        maxRows={20}
        value={text}
        onValueChange={change}
        onBlur={() => void save()}
        error={state.kind === "error" ? `Could not save: ${state.message} Your text is kept here.` : undefined}
      />
      {state.kind === "error" && (
        <div>
          <Button size="sm" icon={RotateCcw} onClick={() => void save()}>
            Retry saving
          </Button>
        </div>
      )}
    </div>
  );
}
