"use client";

import { Building2, FileImage, FileSpreadsheet, FileText, FlaskConical, ShieldCheck, Archive } from "lucide-react";
import type { EntityId, PersonRef, ProjectMember, ProjectRole } from "@big-brain/types";
import { Avatar, AvatarStack, Chip, RoleName, StatusTag, cx } from "@big-brain/ui";
import { fileKind, PROJECT_ROLE_LABEL } from "../lib/project";

const FILE_ICONS = { image: FileImage, spreadsheet: FileSpreadsheet, document: FileText } as const;

/** File type icon in a small tile. Decorative: the name and type sit next to it. */
export function FileIcon({ mimeType, name, className }: { mimeType: string; name: string; className?: string }) {
  const Icon = FILE_ICONS[fileKind(mimeType, name)];
  return (
    <span className={cx("bb-icon-tile shrink-0", className)} aria-hidden>
      <Icon className="bb-ico" aria-hidden />
    </span>
  );
}

/** Solutions and Lab as chips with their icons. */
export function EntityTags({ ids, className }: { ids: readonly EntityId[]; className?: string }) {
  return (
    <span className={cx("inline-flex flex-wrap gap-1.5", className)}>
      {ids.includes("solutions") && <Chip icon={Building2} label="Solutions" />}
      {ids.includes("lab") && <Chip icon={FlaskConical} label="Lab" />}
    </span>
  );
}

export function membersToStack(members: readonly ProjectMember[]) {
  return members.map((m) => ({ id: m.person.id, name: m.person.name, color: m.person.role.color, src: m.person.avatarUrl }));
}

export function MemberStack({ members, max = 4, size }: { members: readonly ProjectMember[]; max?: number; size?: "sm" | "md" }) {
  return <AvatarStack people={membersToStack(members)} max={max} size={size} noun="members" />;
}

/** Lead and Overseer get a tag with a shield; members get none. */
export function ProjectRoleTag({ role, className }: { role: ProjectRole; className?: string }) {
  if (role === "member") return null;
  return (
    <StatusTag tone={role === "lead" ? "amber" : "neutral"} icon={ShieldCheck} className={className}>
      {PROJECT_ROLE_LABEL[role]}
    </StatusTag>
  );
}

export function ArchivedTag({ className }: { className?: string }) {
  return (
    <StatusTag tone="neutral" icon={Archive} className={className}>
      Archived
    </StatusTag>
  );
}

/** Avatar and the name in the role colour. Where the role matters, pair it with a RoleBadge. */
export function PersonName({ person, size = "sm", className }: { person: PersonRef; size?: "sm" | "md"; className?: string }) {
  return (
    <span className={cx("inline-flex min-w-0 items-center gap-2", className)}>
      <Avatar name={person.name} color={person.role.color} src={person.avatarUrl} size={size} />
      <RoleName name={person.name} color={person.role.color} className="truncate" />
    </span>
  );
}
