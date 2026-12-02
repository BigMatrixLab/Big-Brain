"use client";

import type { DashboardProject } from "@big-brain/types";
import { Avatar, RoleName } from "@big-brain/ui";

export function PersonCell({ person }: { person: DashboardProject["lead"] }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Avatar name={person.name} color={person.role.color} src={person.avatarUrl} size="sm" />
      <RoleName name={person.name} color={person.role.color} className="truncate" />
    </span>
  );
}
