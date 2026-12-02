"use client";

import { Users } from "lucide-react";
import type { DashboardTeamMember } from "@big-brain/types";
import { Avatar, EmptyState, Panel, RoleBadge, RoleName, StatusTag } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { ROW_LINK, ViewAllLink } from "../components/pieces";
import { plural } from "../lib/dashboard-format";
import Link from "next/link";

export function TeamPanel({ team, scope }: { team: DashboardTeamMember[]; scope: string }) {
  return (
    <Panel
      id="team"
      className="bb-fill-xl"
      title="Team"
      headingLevel={2}
      icon={Users}
      meta={team.length > 0 ? plural(team.length, "person", "people") : undefined}
      actions={<ViewAllLink href={routes.people} label="View all people" />}
      bodyClassName="standard:px-1.5 standard:py-1.5"
    >
      {team.length === 0 ? (
        <EmptyState icon={Users} title="Nobody here yet">
          People who work in {scope} show up here.
        </EmptyState>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" aria-label={`Team in ${scope}`}>
          {team.map((member) => (
            <li key={member.person.id}>
              <Link href={routes.person(member.person.id)} className={ROW_LINK}>
                <Avatar name={member.person.name} color={member.person.role.color} src={member.person.avatarUrl} size="sm" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="type-ui truncate"><RoleName name={member.person.name} color={member.person.role.color} className="font-semibold" /></span>
                  {member.title ? <span className="bb-muted type-meta truncate">{member.title}</span> : null}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-1">
                  <RoleBadge role={member.person.role} level={member.level} />
                  {member.status === "invited" ? <StatusTag status="pending">Invited</StatusTag> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
