"use client";

import { BookOpen, FolderKanban } from "lucide-react";
import type { DashboardProject, EntityDashboard } from "@big-brain/types";
import { logWeekNumber } from "@big-brain/shared";
import { DonutChart, Panel, StackedBar } from "@big-brain/ui";

const LOG_SERIES = [
  { id: "submitted", label: "Submitted", tone: "success" },
  { id: "late", label: "Late", tone: "attention" },
  { id: "missing", label: "Missing", tone: "danger" },
  { id: "open", label: "Open", tone: "muted" },
] as const;

/** Two charts under the numbers: projects by health, and the Log Book this week against last week. */
export function Glance({ data }: { data: EntityDashboard }) {
  const { stats } = data;
  const count = (status: DashboardProject["status"]) => data.projects.filter((p) => p.status === status).length;
  const logRow = (id: string, label: string, c: EntityDashboard["stats"]["logBook"]) => ({
    id,
    label,
    values: [c.submitted, c.late, c.missing, c.open],
    total: c.expected,
  });
  return (
    <section aria-label="At a glance" className="bb-split bb-split--even grid grid-cols-1 items-stretch gap-4 lg:grid-cols-2">
      {/* Each chart sits in a card like the rest of the page; the card's title names it. */}
      <Panel title="Projects by status" headingLevel={2} icon={FolderKanban} meta={`${stats.activeProjects} active`} className="bb-chartcard">
        <DonutChart
          title="Projects by status"
          data={[
            { id: "on_track", label: "On track", value: count("on_track"), tone: "success" },
            { id: "at_risk", label: "At risk", value: count("at_risk"), tone: "attention" },
            { id: "behind", label: "Behind", value: count("behind"), tone: "danger" },
          ]}
          centerLabel="projects"
          size={150}
          empty={<span className="bb-muted">No active projects yet.</span>}
        />
      </Panel>
      <Panel title="Log Book, people" headingLevel={2} icon={BookOpen} meta={`Week ${logWeekNumber(stats.logBook.weekId)} against week ${logWeekNumber(stats.logBookLastWeek.weekId)}`} className="bb-chartcard">
        <StackedBar
          title="Log Book, people"
          series={LOG_SERIES}
          rows={[logRow("this", "This week", stats.logBook), logRow("last", "Last week", stats.logBookLastWeek)]}
          empty={<span className="bb-muted">Nobody has to log yet.</span>}
        />
      </Panel>
    </section>
  );
}
