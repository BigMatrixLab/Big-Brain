"use client";

import { AlarmClock, CircleAlert, History, Minus, Plus, RotateCcw } from "lucide-react";
import { formatShortDate, formatTime } from "@big-brain/shared";
import type { LogBookVersion } from "@big-brain/types";
import { Button, EmptyState, LoadingRegion, Modal, RoleName, SkeletonText, StatusTag, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { diffLines, summariseChanges, type LineChange } from "../lib/diff-lines";
import { countLines, weekName, weekRange } from "../lib/week-format";

export interface HistoryModalProps {
  weekId: string;
  /** Someone else's log (Admins and Superadmins). */
  personId?: string;
  onClose: () => void;
}

function ChangeLine({ change }: { change: LineChange }) {
  const Icon = change.kind === "added" ? Plus : change.kind === "removed" ? Minus : null;
  return (
    <li
      className={cx(
        "flex items-start gap-2 rounded-chip px-2 py-1 type-ui",
        change.kind === "added" && "bg-success-soft text-text",
        change.kind === "removed" && "bg-danger-soft text-text line-through",
        change.kind === "same" && "text-text-muted",
      )}
    >
      {Icon ? (
        <Icon className={cx("bb-ico mt-[3px] shrink-0", change.kind === "added" ? "text-success" : "text-danger")} aria-hidden />
      ) : (
        <span className="bb-ico mt-[3px] shrink-0" aria-hidden />
      )}
      <span className="min-w-0">
        {change.kind !== "same" && <span className="bb-sr">{change.kind === "added" ? "Added: " : "Removed: "}</span>}
        {change.text}
      </span>
    </li>
  );
}

function VersionItem({ version, previous }: { version: LogBookVersion; previous?: LogBookVersion }) {
  const changes = previous ? diffLines(previous.lines, version.lines) : version.lines.map((text) => ({ kind: "same" as const, text }));
  const verb = version.kind === "submitted" ? "Submitted" : "Edited";
  return (
    <li className="flex flex-col gap-2 rounded-control border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 className="m-0 type-ui font-semibold text-text">Version {version.number}</h3>
        {version.afterDeadline && (
          <StatusTag tone="amber" icon={AlarmClock}>
            After the deadline
          </StatusTag>
        )}
      </div>
      <p className="bb-muted m-0 type-meta">
        {verb} {formatShortDate(version.at)}, {formatTime(version.at)} by <RoleName name={version.by.name} color={version.by.role.color} />
        {" · "}
        {previous ? summariseChanges(changes) : countLines(version.lines.length)}
      </p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={`Lines in version ${version.number}`}>
        {changes.map((change, i) => (
          <ChangeLine key={`${change.kind}-${i}`} change={change} />
        ))}
      </ul>
    </li>
  );
}

/**
 * Every submitted version of a week's log, newest first, with what changed.
 * The writer, Admins and Superadmins can open it; the API checks.
 */
export function HistoryModal({ weekId, personId, onClose }: HistoryModalProps) {
  const history = useResource(() => api.logBook.history({ weekId, personId }), [weekId, personId]);
  const versions = history.status === "ready" ? history.data : [];
  const newestFirst = [...versions].reverse();

  return (
    <Modal
      open
      onClose={onClose}
      title="Edit history"
      icon={History}
      className="max-w-xl"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close history
        </Button>
      }
    >
      <p className="bb-muted m-0 mb-3">
        {weekName(weekId)} · {weekRange(weekId)}. Every submitted version is kept, newest first.
      </p>
      {history.status === "loading" && (
        <LoadingRegion label="Loading history" className="flex flex-col gap-4">
          <SkeletonText lines={["30%", "90%", "70%"]} />
          <SkeletonText lines={["30%", "80%"]} />
        </LoadingRegion>
      )}
      {history.status === "error" && (
        <EmptyState
          alert
          icon={CircleAlert}
          title="Could not load the history"
          action={
            <Button icon={RotateCcw} onClick={history.reload}>
              Retry
            </Button>
          }
        >
          {history.error.message}
        </EmptyState>
      )}
      {history.status === "ready" && versions.length === 0 && (
        <EmptyState icon={History} title="No versions yet">
          History starts when the log is submitted. Drafts are not kept as versions.
        </EmptyState>
      )}
      {newestFirst.length > 0 && (
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {newestFirst.map((version) => (
            <VersionItem key={version.id} version={version} previous={versions[version.number - 2]} />
          ))}
        </ol>
      )}
    </Modal>
  );
}
