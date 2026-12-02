"use client";

import { useRouter } from "next/navigation";
import { BookOpen } from "lucide-react";
import type { EntityDashboard } from "@big-brain/types";
import { EmptyState, Matrix, Panel } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { ViewAllLink } from "../components/pieces";
import { matrixWeeks } from "../lib/dashboard-format";
import { scopeName } from "../lib/scope-name";

export function LogBookPanel({ data }: { data: EntityDashboard }) {
  const router = useRouter();
  const weeks = matrixWeeks(data.logBook.weeks);
  const rows = data.logBook.people.map((row) => ({ id: row.person.id, name: row.person.name, roleColor: row.person.role.color, weeks: row.weeks }));
  return (
    <Panel
      id="log-book"
      className="min-w-0"
      title="Log Book"
      headingLevel={2}
      icon={BookOpen}
      meta="Last 6 weeks"
      actions={<ViewAllLink href={routes.logBookTeam} label="View all of the Log Book grid" />}
    >
      <Matrix
        weeks={weeks}
        people={rows}
        label={`Log Book, ${scopeName(data.entity)}, last 6 weeks`}
        nameWidth="var(--matrix-name)"
        className="[--matrix-name:96px] sm:[--matrix-name:190px]"
        onCellActivate={(person, week) => router.push(`${routes.logBookPerson(person.id)}&week=${encodeURIComponent(week.id)}`)}
        empty={
          <EmptyState icon={BookOpen} title="Nobody logs here yet">
            People in {scopeName(data.entity)} who write a weekly log show up here.
          </EmptyState>
        }
      />
    </Panel>
  );
}
