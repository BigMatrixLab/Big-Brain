"use client";

import { Calendar } from "lucide-react";
import type { EntityDashboard } from "@big-brain/types";
import { EmptyState, Panel } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { MeetingSchedule, ViewAllLink } from "../components/pieces";
import { scopeName } from "../lib/scope-name";
import { Glance } from "./dashboard-glance";
import { Stats } from "./dashboard-stats";
import { ProjectsTable } from "./projects-table";
import { OverdueTable } from "./overdue-table";
import { LogBookPanel } from "./logbook-panel";
import { TeamPanel } from "./team-panel";
import { FinanceSection } from "./finance-section";

export function DashboardBody({ data, now }: { data: EntityDashboard; now: number }) {
  const scope = scopeName(data.entity);
  return (
    <div className="bb-cq flex flex-col gap-8">
      <Stats data={data} />
      <Glance data={data} />
      {/* FUI's table card names itself; Standard hides that bar, so it keeps a heading. */}
      <section id="projects" aria-label="Active projects" className="flex min-w-0 scroll-mt-20 flex-col gap-3">
        <h2 className="bb-section m-0 fui:hidden">Active projects</h2>
        <ProjectsTable projects={data.projects} scope={scope} />
      </section>
      {/* Side by side, the shorter card takes the taller one's height and scrolls (bb-fill-*). */}
      <div className="bb-split grid grid-cols-1 items-start gap-6 xl:grid-cols-3 xl:items-stretch">
        <div className="min-w-0 xl:col-span-2">
          <section id="overdue-cards" aria-label="Overdue cards" className="flex min-w-0 scroll-mt-20 flex-col gap-3">
            <h2 className="bb-section m-0 fui:hidden">Overdue cards</h2>
            <OverdueTable cards={data.overdueCards} scope={scope} now={now} />
          </section>
        </div>
        <TeamPanel team={data.team} scope={scope} />
      </div>
      {/* Each card keeps its own height: neither grows to match the one beside it. */}
      <div className="bb-split bb-split--even grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <LogBookPanel data={data} />
        <Panel
          id="meetings"
          className="scroll-mt-20"
          title="Meetings"
          headingLevel={2}
          icon={Calendar}
          meta="Next 7 days"
          actions={<ViewAllLink href={routes.meetings} label="View all meetings" />}
        >
          {data.meetings.length === 0 ? (
            <EmptyState icon={Calendar} title="No meetings this week">
              Meetings in {scope} for the next 7 days show up here.
            </EmptyState>
          ) : (
            <MeetingSchedule meetings={data.meetings} showEntity={data.entity === "all"} now={now} />
          )}
        </Panel>
      </div>
      {data.finance ? <FinanceSection data={data} /> : null}
    </div>
  );
}
