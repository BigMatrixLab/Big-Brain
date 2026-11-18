"use client";

import { Building2, CircleAlert, CircleCheck, FlaskConical, Mail, Shield, ShieldCheck, UserX } from "lucide-react";
import type { EntityId, Level, PersonStatus } from "@big-brain/types";
import { StatusTag, cx } from "@big-brain/ui";
import { ENTITY_LABEL, LEVEL_LABEL, STATUS_LABEL } from "../lib/labels";

/** Active, Invited or Deactivated, with an icon and the word. */
export function AccountStatusTag({ status, onPanel }: { status: PersonStatus; onPanel?: boolean }) {
  if (status === "active") return <StatusTag tone="done" icon={CircleCheck} onPanel={onPanel}>{STATUS_LABEL.active}</StatusTag>;
  if (status === "invited") return <StatusTag tone="amber" icon={Mail} onPanel={onPanel}>{STATUS_LABEL.invited}</StatusTag>;
  return <StatusTag tone="neutral" icon={UserX} onPanel={onPanel}>{STATUS_LABEL.deactivated}</StatusTag>;
}

/** 2FA on, off, or off while the level requires it. */
export function TwoFactorTag({ enabled, level, onPanel }: { enabled: boolean; level: Level; onPanel?: boolean }) {
  if (enabled) return <StatusTag tone="done" icon={ShieldCheck} onPanel={onPanel}>On</StatusTag>;
  if (level !== "member") return <StatusTag tone="red" icon={CircleAlert} onPanel={onPanel}>Off, required</StatusTag>;
  return <StatusTag tone="neutral" icon={Shield} onPanel={onPanel}>Off</StatusTag>;
}

/** The permission level as a word; Admin and Superadmin add the shield used by RoleBadge. */
export function LevelLabel({ level, className }: { level: Level; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap", className)}>
      {level !== "member" ? <ShieldCheck className="bb-ico text-text-muted" aria-hidden /> : null}
      {LEVEL_LABEL[level]}
    </span>
  );
}

const ENTITY_ICON = { solutions: Building2, lab: FlaskConical } as const;

/** Solutions and Lab with their icons, in a fixed order. */
export function EntityList({ ids, className }: { ids: readonly EntityId[]; className?: string }) {
  const shown = (["solutions", "lab"] as const).filter((id) => ids.includes(id));
  return (
    <span className={cx("inline-flex flex-wrap items-center gap-x-3 gap-y-1", className)}>
      {shown.map((id) => {
        const Icon = ENTITY_ICON[id];
        return (
          <span key={id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Icon className="bb-ico text-text-muted" aria-hidden />
            {ENTITY_LABEL[id]}
          </span>
        );
      })}
    </span>
  );
}
