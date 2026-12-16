"use client";

import Link from "next/link";
import type { AuditEntry } from "@big-brain/types";
import { formatDate, formatDateTime, formatRelative, formatTime } from "@big-brain/shared";
import { Avatar, RoleName, cx, type TableColumn } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { AUDIT_ACTIONS } from "../lib/audit-actions";

/** The action's icon and label. */
export function AuditActionLabel({ entry, className }: { entry: Pick<AuditEntry, "action">; className?: string }) {
  const meta = AUDIT_ACTIONS[entry.action];
  const Icon = meta.icon;
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap", className)}>
      <Icon className="bb-ico text-text-muted" aria-hidden />
      {meta.label}
    </span>
  );
}

/** Avatar and the actor's name in their role colour. */
export function AuditActor({ entry }: { entry: Pick<AuditEntry, "actor"> }) {
  return (
    <span className="inline-flex items-center gap-2 whitespace-nowrap">
      <Avatar name={entry.actor.name} color={entry.actor.role.color} src={entry.actor.avatarUrl} size="sm" />
      <RoleName name={entry.actor.name} color={entry.actor.role.color} />
    </span>
  );
}

/** A person target links to their account; anything else is plain text. */
export function AuditTargetLabel({ entry }: { entry: Pick<AuditEntry, "target"> }) {
  if (entry.target.type === "person") {
    return (
      <Link href={routes.person(entry.target.id)} className="bb-link">
        {entry.target.label}
      </Link>
    );
  }
  return <span>{entry.target.label}</span>;
}

/** Columns for the audit table. Time is in Dhaka. */
export function auditColumns(): TableColumn<AuditEntry>[] {
  return [
    {
      id: "time",
      header: "Time (Dhaka)",
      cell: (e) => (
        <time dateTime={e.at} className="flex flex-col whitespace-nowrap" title={formatRelative(e.at)}>
          <span>{formatDate(e.at)}</span>
          <span className="bb-mono type-meta text-text-muted">{formatTime(e.at)}</span>
        </time>
      ),
    },
    { id: "actor", header: "Actor", cell: (e) => <AuditActor entry={e} /> },
    {
      id: "action",
      header: "Action and details",
      cell: (e) => (
        <span className="flex min-w-56 flex-col gap-0.5">
          <AuditActionLabel entry={e} className="font-semibold text-text" />
          <span className="type-meta text-text-muted">{e.details}</span>
        </span>
      ),
    },
    { id: "target", header: "Target", cell: (e) => <span className="block min-w-36"><AuditTargetLabel entry={e} /></span> },
    {
      id: "origin",
      header: "IP and device",
      cell: (e) => (
        <span className="flex flex-col whitespace-nowrap">
          <span className="bb-mono">{e.ip}</span>
          <span className="type-meta text-text-muted">{e.device}</span>
        </span>
      ),
    },
  ];
}

/** Compact list of entries for a person's page: action, details, who and when. */
export function AuditMiniList({ entries }: { entries: AuditEntry[] }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {entries.map((entry) => (
        <li key={entry.id} className="flex flex-col gap-0.5 border-separator py-2.5 not-first:border-t">
          <span className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <AuditActionLabel entry={entry} className="type-ui font-semibold text-text" />
            <time dateTime={entry.at} className="type-meta text-text-muted" title={formatDateTime(entry.at)}>
              {formatRelative(entry.at)}
            </time>
          </span>
          <span className="type-meta text-text-muted">
            {entry.details}. By {entry.actor.name}
            {entry.target.type === "person" ? ` for ${entry.target.label}` : ""}.
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Phones: one card per entry with every column as a line. */
export function AuditCards({ entries, className, countText }: { entries: AuditEntry[]; className?: string; countText?: string }) {
  return (
    <div className={cx("bb-tablecard bb-cut", className)}>
      <div className="bb-panel__head bb-tablecard__head" aria-hidden>
        <span>
          <span className="bb-label block">Audit log entries</span>
        </span>
        {countText ? (
          <span>
            <span className="bb-panel__meta">{countText}</span>
          </span>
        ) : null}
      </div>
      <div className="bb-tablecard__title fui:hidden">
        <span className="bb-tablecard__name">
          <h2 className="bb-tablecard__heading">Entries</h2>
          {countText ? <span className="bb-tablecard__meta">{countText}</span> : null}
        </span>
      </div>
    <ul aria-label="Audit log entries" className="m-0 flex list-none flex-col p-0">
      {entries.map((entry) => (
        <li key={entry.id} className="flex flex-col gap-1.5 border-separator px-4 py-3 not-first:border-t">
          <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <AuditActionLabel entry={entry} className="type-ui font-semibold text-text" />
            <time dateTime={entry.at} className="type-meta text-text-muted">
              {formatDateTime(entry.at)}
            </time>
          </span>
          <span className="type-ui">
            <AuditTargetLabel entry={entry} />
            <span className="text-text-muted">. {entry.details}</span>
          </span>
          <span className="type-meta flex flex-wrap items-center gap-x-2 gap-y-1 text-text-muted">
            <AuditActor entry={entry} />
            <span aria-hidden>·</span>
            <span className="bb-mono">{entry.ip}</span>
            <span>{entry.device}</span>
          </span>
        </li>
      ))}
    </ul>
    </div>
  );
}
