"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dhakaDayKey, formatShortDate, formatShortDayKey } from "@big-brain/shared";
import type { LogBookEntry, LogBookLine } from "@big-brain/types";
import { LogEntry, Note, useToast, type LogSaveState } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useAction } from "@/shared/data/use-resource";
import { weekName } from "../lib/week-format";
import { WeekCard } from "./week-card";

/** Pause after typing before a draft saves. */
const SAVE_DELAY_MS = 800;

export interface WeekEditorProps {
  entry: LogBookEntry;
  /** After every save or submit, so the week list can update. */
  onEntryChange: (entry: LogBookEntry) => void;
  onPreviousWeek?: () => void;
  onNextWeek?: () => void;
  onViewHistory: () => void;
}

function newLineId(): string {
  return `line_${Math.random().toString(36).slice(2, 10)}`;
}

function filled(lines: LogBookLine[]): LogBookLine[] {
  return lines.filter((line) => line.text.trim() !== "");
}

/**
 * The signed-in person's own week: WeekRail and LogEntry with auto-save,
 * Import from my cards and Submit log. Reset it with a `key` per week.
 */
export function WeekEditor({ entry, onEntryChange, onPreviousWeek, onNextWeek, onViewHistory }: WeekEditorProps) {
  const { toast } = useToast();
  const [lines, setLines] = useState<LogBookLine[]>(entry.lines);
  const [meta, setMeta] = useState(entry);
  const [saveState, setSaveState] = useState<LogSaveState | undefined>(undefined);
  const [announcement, setAnnouncement] = useState("");
  const editorRef = useRef<HTMLDivElement>(null);

  const [saveDraft] = useAction((input: { weekId: string; lines: LogBookLine[] }) => api.logBook.saveDraft(input));
  const [submitLog, submitState] = useAction((input: { weekId: string; lines: LogBookLine[] }) => api.logBook.submit(input));
  const [importCards] = useAction((weekId: string) => api.logBook.importFromCards({ weekId }));

  // Auto-save queue: one save at a time; edits made during a save go in the next one.
  const latest = useRef(lines);
  const dirty = useRef(false);
  const flight = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const submitted = meta.status === "submitted" || meta.status === "late";
  const submittedRef = useRef(submitted);
  submittedRef.current = submitted;
  const onEntryChangeRef = useRef(onEntryChange);
  onEntryChangeRef.current = onEntryChange;

  const flush = useCallback((): Promise<void> => {
    clearTimeout(timer.current);
    if (flight.current) return flight.current;
    if (!dirty.current) return Promise.resolve();
    // A submitted log cannot be emptied; wait for a line instead of failing.
    if (submittedRef.current && filled(latest.current).length === 0) return Promise.resolve();
    dirty.current = false;
    setSaveState("saving");
    const run = (async () => {
      const result = await saveDraft({ weekId: entry.weekId, lines: latest.current });
      flight.current = null;
      if (!result) {
        dirty.current = true;
        setSaveState("error");
        return;
      }
      setMeta(result);
      setSaveState("saved");
      onEntryChangeRef.current(result);
      if (dirty.current) await flush();
    })();
    flight.current = run;
    return run;
  }, [entry.weekId, saveDraft]);

  const change = (next: LogBookLine[]) => {
    setLines(next);
    latest.current = next;
    dirty.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
  };

  // Save what is left when leaving the week, and warn before closing the tab with unsaved lines.
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current || flight.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      if (dirty.current) void flush();
    };
  }, [flush]);

  const submit = async () => {
    clearTimeout(timer.current);
    if (flight.current) await flight.current;
    dirty.current = false;
    const result = await submitLog({ weekId: entry.weekId, lines: latest.current });
    if (!result) {
      dirty.current = true;
      return;
    }
    setMeta(result);
    setSaveState(undefined);
    onEntryChangeRef.current(result);
    toast({
      title: result.status === "late" ? `${weekName(result.weekId)} submitted late` : `${weekName(result.weekId)} submitted`,
      description: "You can still edit it. Every change is kept in the history.",
      tone: "success",
    });
  };

  useEffect(() => {
    if (submitState.error) {
      toast({ title: "Could not submit your log", description: submitState.error.message, tone: "danger" });
    }
  }, [submitState.error, toast]);

  const importFromCards = async () => {
    const suggestions = await importCards(entry.weekId);
    if (!suggestions) {
      toast({ title: "Could not import your cards", description: "Nothing was added. Try again in a moment.", tone: "danger" });
      return;
    }
    const have = new Set(latest.current.map((line) => line.text.trim().toLowerCase()));
    const fresh = suggestions.filter((s) => !have.has(s.text.toLowerCase()));
    if (fresh.length === 0) {
      toast({ title: "No new cards to import", description: "Cards you are on, to do, in progress, in review or done this week, show up here." });
      return;
    }
    const before = latest.current;
    // Drop an empty first line so the imported ones do not sit under a blank bullet.
    const kept = filled(before).length === 0 ? [] : before;
    change([...kept, ...fresh.map((s) => ({ id: newLineId(), text: s.text }))]);
    toast({
      title: fresh.length === 1 ? "Added 1 line from your cards" : `Added ${fresh.length} lines from your cards`,
      description: "Edit them as you like.",
      tone: "success",
      onUndo: () => change(before),
    });
  };

  const now = entry.now;
  const today = dhakaDayKey(now);
  const loggedDays = useMemo(
    () => Array.from(new Set(filled(lines).map((line) => line.day ?? today))),
    [lines, today],
  );

  const selectDay = (dayKey: string) => {
    const index = lines.findIndex((line) => (line.day ?? today) === dayKey && line.text.trim() !== "");
    const fields = editorRef.current?.querySelectorAll("textarea");
    const field = index >= 0 ? fields?.[index] : undefined;
    if (field) {
      field.focus();
      setAnnouncement("");
      return;
    }
    setAnnouncement(`No lines from ${formatShortDayKey(dayKey)} yet.`);
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <WeekCard
        title="Your week"
        status={meta.status}
        lineCount={filled(lines).length}
        submittedAt={meta.submittedAt}
        week={entry.weekId}
        now={now}
        loggedDays={loggedDays}
        submitted={submitted}
        onSelectDay={selectDay}
        onPreviousWeek={onPreviousWeek}
        onNextWeek={onNextWeek}
        previousDisabled={!onPreviousWeek}
        nextDisabled={!onNextWeek}
      />
      <span className="bb-sr" aria-live="polite">
        {announcement}
      </span>
      {meta.autoFilled ? (
        <Note size="small">This week was filled from your cards on Thursday. Edit, add or remove lines as you like, or use Import from my cards to add cards that changed since.</Note>
      ) : null}
      <div ref={editorRef}>
        <LogEntry
          week={entry.weekId}
          now={now}
          lines={lines}
          status={meta.status === "exempt" ? "draft" : meta.status}
          onLinesChange={(next) => change(next as LogBookLine[])}
          saveState={saveState}
          savedAt={meta.savedAt ?? undefined}
          onRetrySave={() => {
            dirty.current = true;
            void flush();
          }}
          onSubmit={submit}
          submitting={submitState.busy}
          submittedAt={meta.submittedAt ?? undefined}
          onImportFromCards={importFromCards}
          editCount={meta.editCount}
          onViewHistory={submitted ? onViewHistory : undefined}
          createLineId={newLineId}
        />
      </div>
    </div>
  );
}
