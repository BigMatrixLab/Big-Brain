import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { AlarmClock, BookOpen, Check, CircleAlert, CircleCheck, CircleDashed, History, ListChecks, Plus, RotateCcw, SendHorizontal, X } from "lucide-react";
import { formatShortDate, formatTime, logWeekFor } from "@big-brain/shared";
import { cx } from "../../lib/cx";
import { CardScroll } from "../../lib/card-scroll";

/** HUD code for FUI ("LOG01"); Standard ignores it. */
const CARD_CODE = { "--bb-code": '"LOG"' } as CSSProperties;
import { Button } from "../../actions/button";
import { IconButton } from "../../actions/icon-button";
import { EmptyState } from "../../display/empty-state";
import { LoadingRegion, Skeleton } from "../../display/loader";
import { RoleName } from "../../display/role-badge";
import { StatusTag, type StatusName } from "../../display/status-tag";
import { logWeekNumber, logWeekRange, splitLine } from "./records-format";

type DateInput = Date | string | number;

export interface LogLine {
  id: string;
  text: string;
}

/** Draft: written, not submitted. Submitted: on time. Late: submitted or edited after Thursday 23:59. Missing: the week ended with nothing submitted. */
export type LogEntryStatus = "draft" | "submitted" | "late" | "missing";

export type LogSaveState = "saving" | "saved" | "error";

export interface LogEntryPerson {
  id: string;
  name: string;
  role: { name: string; color: string };
}

export interface LogEntryProps {
  /** Any moment in the week, usually its Sunday as "2026-11-15". */
  week: DateInput;
  lines: LogLine[];
  status: LogEntryStatus;
  /** The writer's own log. False shows the read-only view others see. Default true. */
  editable?: boolean;
  /** Every edit. Save drafts as people type (debounce in the caller) and report back through `saveState`. */
  onLinesChange?: (lines: LogLine[]) => void;
  saveState?: LogSaveState;
  /** When the last save finished, for "Saved 10:41". */
  savedAt?: DateInput;
  onRetrySave?: () => void;
  /** Submit asks nothing. Hidden once the log is submitted; later edits save in place. */
  onSubmit?: () => void;
  submitting?: boolean;
  submittedAt?: DateInput;
  /** Suggests lines from cards moved to Done this week. */
  onImportFromCards?: () => void;
  /** Whose log this is, shown in the read-only view. */
  author?: LogEntryPerson;
  /** Number of edits after submission, for the history link. */
  editCount?: number;
  onViewHistory?: () => void;
  /** "Now", for whether the week has ended. Defaults to the current time. */
  now?: DateInput;
  loading?: boolean;
  /** What went wrong loading the log. Shows Retry when `onRetry` is set. */
  error?: ReactNode;
  onRetry?: () => void;
  /** Id for a new line. Defaults to a random string. */
  createLineId?: () => string;
  className?: string;
}

const STATUS_TAG: Record<LogEntryStatus, StatusName> = {
  draft: "draft",
  submitted: "submitted",
  late: "late",
  missing: "missing",
};

function randomLineId(): string {
  return `line_${Math.random().toString(36).slice(2, 10)}`;
}

function toMs(input: DateInput): number {
  return (input instanceof Date ? input : new Date(input)).getTime();
}

interface PendingFocus {
  id: string;
  caret: number | "end";
}

interface LineInputProps {
  line: LogLine;
  index: number;
  count: number;
  register: (id: string, el: HTMLTextAreaElement | null) => void;
  onChange: (id: string, text: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>, line: LogLine, index: number) => void;
  onRemove: (index: number) => void;
}

function LineInput({ line, index, count, register, onChange, onKeyDown, onRemove }: LineInputProps) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  // Grow with the text so long lines wrap instead of scrolling.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [line.text]);

  return (
    <li className="group items-start">
      <textarea
        ref={(el) => {
          ref.current = el;
          register(line.id, el);
        }}
        rows={1}
        value={line.text}
        aria-label={`Line ${index + 1} of ${count}`}
        placeholder={index === 0 ? "Start with a verb: Finished, Reviewed, Fixed" : undefined}
        className="m-0 min-w-0 flex-1 resize-none overflow-hidden rounded-chip border-0 bg-transparent px-1 py-0 text-inherit placeholder:text-text-muted focus:shadow-focus focus:outline-none"
        onChange={(event) => onChange(line.id, event.target.value)}
        onKeyDown={(event) => onKeyDown(event, line, index)}
      />
      <IconButton
        label={`Remove line ${index + 1}`}
        icon={X}
        size="sm"
        className="-my-1 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
        onClick={() => onRemove(index)}
      />
    </li>
  );
}

function SaveIndicator({
  saveState,
  savedAt,
  onRetrySave,
}: Pick<LogEntryProps, "saveState" | "savedAt" | "onRetrySave">) {
  if (saveState === "saving") {
    return (
      <span className="bb-saved" role="status">
        <span className="bb-spin" aria-hidden />
        Saving...
      </span>
    );
  }
  if (saveState === "error") {
    return (
      <span className="bb-saved text-danger [&_.bb-ico]:text-danger">
        <CircleAlert className="bb-ico" aria-hidden />
        <span role="alert">Not saved. Check your connection.</span>
        {onRetrySave && (
          <button type="button" className="bb-link cursor-pointer" onClick={onRetrySave}>
            Retry
          </button>
        )}
      </span>
    );
  }
  if (saveState === "saved" && savedAt !== undefined) {
    return (
      <span className="bb-saved" role="status">
        <Check className="bb-ico" aria-hidden />
        Saved {formatTime(savedAt)}
      </span>
    );
  }
  return null;
}

/**
 * When the week was submitted, as a readout: a tone mark, "Submitted" (or
 * "Submitted late") over the date and time, and the edit count as a chip.
 * Looks: `.bb-logstamp`.
 */
function SubmitStamp({ submittedAt, late, editCount }: { submittedAt?: DateInput; late: boolean; editCount?: number }) {
  const Mark = submittedAt === undefined ? CircleDashed : late ? AlarmClock : CircleCheck;
  return (
    <span className={cx("bb-logstamp", submittedAt === undefined ? "is-open" : late ? "is-late" : "is-done")}>
      <span aria-hidden className="bb-logstamp__mark">
        <Mark className="bb-ico" aria-hidden />
      </span>
      <span className="bb-logstamp__read">
        <span className="bb-logstamp__label">{submittedAt === undefined ? "Status" : late ? "Submitted late" : "Submitted"}</span>
        <span className="bb-logstamp__value">
          {submittedAt === undefined ? (
            "Not submitted"
          ) : (
            <>
              {formatShortDate(submittedAt)}
              <span className="bb-sr">, </span> <small>{formatTime(submittedAt)}</small>
            </>
          )}
        </span>
      </span>
      {editCount ? (
        <span className="bb-logstamp__chip">
          <History className="bb-ico" aria-hidden />
          {editCount === 1 ? "1 edit" : `${editCount} edits`}
        </span>
      ) : null}
    </span>
  );
}

/**
 * A week's Log Book entry: short bullet lines, auto-saved, submitted once.
 * Enter adds a line, Backspace on an empty line removes it.
 * Spec: design/components/standard/LogEntry.
 */
export function LogEntry({
  week: weekInput,
  lines,
  status,
  editable = true,
  onLinesChange,
  saveState,
  savedAt,
  onRetrySave,
  onSubmit,
  submitting = false,
  submittedAt,
  onImportFromCards,
  author,
  editCount,
  onViewHistory,
  now,
  loading = false,
  error,
  onRetry,
  createLineId = randomLineId,
  className,
}: LogEntryProps) {
  const week = useMemo(() => logWeekFor(weekInput), [weekInput]);
  const weekLabel = `Week ${logWeekNumber(week)} · ${logWeekRange(week)}`;
  const weekOver = toMs(now ?? Date.now()) > week.end.getTime();
  const isSubmitted = status === "submitted" || status === "late";

  const inputs = useRef(new Map<string, HTMLTextAreaElement>());
  const addRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<PendingFocus | "add" | null>(null);

  const register = useCallback((id: string, el: HTMLTextAreaElement | null) => {
    if (el) inputs.current.set(id, el);
    else inputs.current.delete(id);
  }, []);

  useEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;
    if (target === "add") {
      addRef.current?.focus();
      return;
    }
    const el = inputs.current.get(target.id);
    if (!el) return;
    el.focus();
    const caret = target.caret === "end" ? el.value.length : target.caret;
    el.setSelectionRange(caret, caret);
  });

  const update = (next: LogLine[]) => onLinesChange?.(next);

  const addLine = (afterIndex = lines.length - 1, text = "") => {
    const line = { id: createLineId(), text };
    const next = [...lines];
    next.splice(afterIndex + 1, 0, line);
    pendingFocus.current = { id: line.id, caret: 0 };
    update(next);
  };

  const removeLine = (index: number) => {
    const next = lines.filter((_, i) => i !== index);
    const neighbour = next[index - 1] ?? next[index];
    pendingFocus.current = neighbour ? { id: neighbour.id, caret: "end" } : "add";
    update(next);
  };

  const changeLine = (id: string, text: string) => {
    update(lines.map((l) => (l.id === id ? { ...l, text } : l)));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>, line: LogLine, index: number) => {
    if (event.nativeEvent.isComposing) return;
    const el = event.currentTarget;
    const atStart = el.selectionStart === 0 && el.selectionEnd === 0;
    const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length;

    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      const [before, after] = splitLine(line.text, el.selectionStart);
      const added = { id: createLineId(), text: after };
      const next = lines.map((l) => (l.id === line.id ? { ...l, text: before } : l));
      next.splice(index + 1, 0, added);
      pendingFocus.current = { id: added.id, caret: 0 };
      update(next);
      return;
    }
    if (event.key === "Backspace" && line.text === "") {
      event.preventDefault();
      removeLine(index);
      return;
    }
    if (event.key === "Backspace" && atStart && index > 0) {
      // Join with the line above, caret at the seam.
      event.preventDefault();
      const prev = lines[index - 1];
      if (!prev) return;
      const joined = prev.text ? `${prev.text} ${line.text}` : line.text;
      pendingFocus.current = { id: prev.id, caret: prev.text ? prev.text.length + 1 : 0 };
      update(lines.filter((_, i) => i !== index).map((l) => (l.id === prev.id ? { ...l, text: joined } : l)));
      return;
    }
    if (event.key === "ArrowUp" && atStart && index > 0) {
      event.preventDefault();
      inputs.current.get(lines[index - 1]?.id ?? "")?.focus();
      return;
    }
    if (event.key === "ArrowDown" && atEnd && index < lines.length - 1) {
      event.preventDefault();
      const el2 = inputs.current.get(lines[index + 1]?.id ?? "");
      el2?.focus();
      el2?.setSelectionRange(0, 0);
    }
  };

  const head = (
    <div className="bb-panel__head">
      <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
        <span className="bb-icon-tile bb-icon-tile--sm" style={{ "--tone": "var(--accent)" } as CSSProperties} aria-hidden>
          <BookOpen className="bb-ico" aria-hidden />
        </span>
        {author && (
          <span className="type-ui">
            <RoleName name={author.name} color={author.role.color} />
          </span>
        )}
        <span className="bb-label">{weekLabel}</span>
      </span>
      {!loading && !error && <StatusTag status={STATUS_TAG[status]} onPanel />}
    </div>
  );

  if (loading) {
    return (
      <section className={cx("bb-panel bb-cut bb-logentry", className)} style={CARD_CODE} aria-label={`Log Book, ${weekLabel}`}>
        {head}
        <div className="bb-panel__body">
          <LoadingRegion label="Loading log" className="flex flex-col gap-3 py-1">
            <Skeleton width="85%" />
            <Skeleton width="65%" />
            <Skeleton width="75%" />
          </LoadingRegion>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section className={cx("bb-panel bb-cut bb-logentry", className)} style={CARD_CODE} aria-label={`Log Book, ${weekLabel}`}>
        {head}
        <EmptyState
          alert
          icon={CircleAlert}
          title="Could not load this log"
          action={
            onRetry ? (
              <Button variant="secondary" icon={RotateCcw} onClick={onRetry}>
                Retry
              </Button>
            ) : undefined
          }
        >
          {error}
        </EmptyState>
      </section>
    );
  }

  const filled = lines.filter((l) => l.text.trim() !== "").length;
  const firstName = author?.name.replace(/^(Dr|Md|Mr|Mrs|Ms|Prof)\.?\s+/i, "").split(" ")[0] ?? "They";

  // Read-only: what Admins and the writer's history view see.
  if (!editable) {
    return (
      <section className={cx("bb-panel bb-cut bb-logentry", className)} style={CARD_CODE} aria-label={`Log Book, ${weekLabel}`}>
        {head}
        {filled === 0 ? (
          <EmptyState icon={status === "missing" ? CircleAlert : BookOpen} title={`${firstName} has not logged this week`}>
            {status === "missing" ? "Missing weeks show in red on the Admin view." : "Lines appear here once they are written."}
          </EmptyState>
        ) : (
          <CardScroll className="bb-panel__body">
            <ul className="bb-bullets">
              {lines
                .filter((l) => l.text.trim() !== "")
                .map((l) => (
                  <li key={l.id}>{l.text}</li>
                ))}
            </ul>
          </CardScroll>
        )}
        {(submittedAt !== undefined || onViewHistory) && (
          <div className="bb-panel__foot bb-logfoot flex-wrap justify-between">
            <SubmitStamp submittedAt={submittedAt} late={status === "late"} editCount={editCount} />
            {onViewHistory && (
              <Button variant="secondary" size="sm" icon={History} onClick={onViewHistory}>
                View history
              </Button>
            )}
          </div>
        )}
      </section>
    );
  }

  const importButton = onImportFromCards ? (
    <Button variant="secondary" size="sm" icon={ListChecks} onClick={onImportFromCards}>
      Import from my cards
    </Button>
  ) : null;

  if (lines.length === 0) {
    return (
      <section className={cx("bb-panel bb-cut bb-logentry", className)} style={CARD_CODE} aria-label={`Log Book, ${weekLabel}`}>
        {head}
        <EmptyState
          icon={BookOpen}
          title="Write this week's log"
          action={
            <Button ref={addRef} variant="solid" icon={Plus} onClick={() => addLine(-1)}>
              Add a line
            </Button>
          }
          secondaryAction={importButton}
        >
          {weekOver
            ? "This week was not logged. You can still fill it in; it will be marked Late."
            : "Three short lines that start with a verb are enough."}
        </EmptyState>
      </section>
    );
  }

  return (
    <section className={cx("bb-panel bb-cut bb-logentry", className)} style={CARD_CODE} aria-label={`Log Book, ${weekLabel}`}>
      {head}
      <CardScroll className="bb-panel__body">
        <ul className="bb-bullets" aria-label="Lines">
          {lines.map((line, index) => (
            <LineInput
              key={line.id}
              line={line}
              index={index}
              count={lines.length}
              register={register}
              onChange={changeLine}
              onKeyDown={handleKeyDown}
              onRemove={removeLine}
            />
          ))}
        </ul>
        <button
          ref={addRef}
          type="button"
          className="bb-addline w-full cursor-pointer rounded-chip text-left focus-visible:shadow-focus focus-visible:outline-none"
          onClick={() => addLine()}
        >
          <Plus className="bb-ico" aria-hidden />
          Add a line
        </button>
        {!isSubmitted && weekOver && (
          <p className="bb-muted type-meta m-0 mt-1">This week ended on Thursday. Submitting now marks it Late.</p>
        )}
      </CardScroll>
      <div className="bb-panel__foot bb-logfoot flex-wrap justify-between">
        <span className="flex min-w-0 flex-wrap items-center gap-3">
          <SaveIndicator saveState={saveState} savedAt={savedAt} onRetrySave={onRetrySave} />
          {isSubmitted && submittedAt !== undefined && !saveState && (
            <SubmitStamp submittedAt={submittedAt} late={status === "late"} editCount={editCount} />
          )}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          {isSubmitted ? (
            onViewHistory && (
              <Button variant="secondary" size="sm" icon={History} onClick={onViewHistory}>
                View history
              </Button>
            )
          ) : (
            <>
              {importButton}
              {onSubmit && (
                <Button
                  variant="solid"
                  icon={SendHorizontal}
                  onClick={onSubmit}
                  busy={submitting}
                  busyLabel="Submitting..."
                  disabled={filled === 0}
                  title={filled === 0 ? "Write at least one line to submit" : undefined}
                >
                  Submit log
                </Button>
              )}
            </>
          )}
        </span>
      </div>
    </section>
  );
}
