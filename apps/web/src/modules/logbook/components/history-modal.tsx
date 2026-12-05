"use client";

import { AlarmClock, CircleAlert, History, Minus, Pencil, Plus, RotateCcw, SendHorizontal } from "lucide-react";
import { formatShortDate, formatTime } from "@big-brain/shared";
import type { LogBookVersion } from "@big-brain/types";
import { Avatar, Button, EmptyState, LoadingRegion, SkeletonText, StatusTag, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { PersonLink } from "@/shared/people/person-link";
import { useResource } from "@/shared/data/use-resource";
import { Sheet } from "@/shell/sheet";
import { diffLines, type LineChange } from "../lib/diff-lines";
import { countLines, weekRange, weekShortName } from "../lib/week-format";
import { MetaChip } from "./meta-chip";

export interface HistoryModalProps {
  weekId: string;
  /** Someone else's log (Admins and Superadmins). */
  personId?: string;
  onClose: () => void;
}

function ChangeLine({ change }: { change: LineChange }) {
  const Icon = change.kind === "added" ? Plus : change.kind === "removed" ? Minus : null;
  return (
    <li className={cx("bb-history__line", `is-${change.kind}`)}>
      <span aria-hidden className="bb-history__marker">
        {Icon ? <Icon className="bb-ico" aria-hidden /> : null}
      </span>
      <span className="min-w-0">
        {change.kind !== "same" && <span className="bb-sr">{change.kind === "added" ? "Added: " : "Removed: "}</span>}
        {change.text}
      </span>
    </li>
  );
}

function VersionItem({ version, previous, latest }: { version: LogBookVersion; previous?: LogBookVersion; latest: boolean }) {
  const changes = previous ? diffLines(previous.lines, version.lines) : version.lines.map((text) => ({ kind: "same" as const, text }));
  const added = changes.filter((c) => c.kind === "added").length;
  const removed = changes.filter((c) => c.kind === "removed").length;
  const submitted = version.kind === "submitted";
  return (
    <li className={cx("bb-history__item", latest && "is-latest")}>
      <span aria-hidden className="bb-history__node">
        V{version.number}
      </span>
      <div className="bb-history__card">
        <div className="bb-history__head">
          <h3 className="bb-history__title">
            <span className="bb-sr">Version {version.number}, </span>
            {submitted ? <SendHorizontal className="bb-ico" aria-hidden /> : <Pencil className="bb-ico" aria-hidden />}
            {submitted ? "Submitted" : "Edited"}
          </h3>
          <span className="flex flex-wrap items-center gap-1">
            {latest ? <MetaChip tone="accent">Current</MetaChip> : null}
            {version.afterDeadline ? (
              <StatusTag tone="amber" icon={AlarmClock}>
                Late
              </StatusTag>
            ) : null}
          </span>
        </div>
        <div className="bb-history__meta">
          <Avatar name={version.by.name} color={version.by.role.color} src={version.by.avatarUrl} size="sm" />
          <span className="flex min-w-0 flex-col">
            <PersonLink person={version.by} colored className="truncate type-ui font-semibold" />
            <span className="bb-history__time">
              {formatShortDate(version.at)} <small>{formatTime(version.at)}</small>
            </span>
          </span>
        </div>
        <span className="flex flex-wrap gap-1">
          {previous ? (
            <>
              {added > 0 ? (
                <MetaChip icon={Plus} tone="success">
                  {added} added
                </MetaChip>
              ) : null}
              {removed > 0 ? (
                <MetaChip icon={Minus} tone="danger">
                  {removed} removed
                </MetaChip>
              ) : null}
              {added === 0 && removed === 0 ? <MetaChip tone="muted">No changes</MetaChip> : null}
            </>
          ) : (
            <MetaChip>{countLines(version.lines.length)}</MetaChip>
          )}
        </span>
        <ul className="bb-history__lines" aria-label={`Lines in version ${version.number}`}>
          {changes.map((change, i) => (
            <ChangeLine key={`${change.kind}-${i}`} change={change} />
          ))}
        </ul>
      </div>
    </li>
  );
}

/**
 * Every submitted version of a week's log, newest first, with what changed,
 * as a timeline in a side sheet (a bottom sheet on phones).
 * The writer, Admins and Superadmins can open it; the API checks.
 */
export function HistoryModal({ weekId, personId, onClose }: HistoryModalProps) {
  const history = useResource(() => api.logBook.history({ weekId, personId }), [weekId, personId]);
  const versions = history.status === "ready" ? history.data : [];
  const newestFirst = [...versions].reverse();
  const newest = newestFirst[0];

  return (
    <Sheet
      open
      onClose={onClose}
      title="Edit history"
      className="bb-cardsheet sm:max-w-[480px]"
      footer={
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Close history
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 p-4">
        <dl className="bb-logfacts bb-logfacts--row">
          <div>
            <dt>Week</dt>
            <dd>
              {weekShortName(weekId)} <small>{weekRange(weekId)}</small>
            </dd>
          </div>
          <div>
            <dt>Versions</dt>
            <dd>{history.status === "ready" ? versions.length : "-"}</dd>
          </div>
          <div>
            <dt>Last change</dt>
            <dd>
              {newest ? (
                <>
                  {formatShortDate(newest.at)} <small>{formatTime(newest.at)}</small>
                </>
              ) : (
                "-"
              )}
            </dd>
          </div>
        </dl>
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
            History starts when the log is submitted.
          </EmptyState>
        )}
        {newestFirst.length > 0 && (
          <ol className="bb-history" aria-label="Versions, newest first">
            {newestFirst.map((version, i) => (
              <VersionItem key={version.id} version={version} previous={versions[version.number - 2]} latest={i === 0} />
            ))}
          </ol>
        )}
      </div>
    </Sheet>
  );
}
