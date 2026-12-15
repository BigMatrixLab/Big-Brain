"use client";

import { AlarmClock, BookOpen, Calendar, CircleAlert, CircleCheck, FolderKanban, Users } from "lucide-react";
import type { DashboardProject, EntityDashboard } from "@big-brain/types";
import { formatShortDayKey } from "@big-brain/shared";
import { MiniBars, MiniRanks, StatCard, StatusTag } from "@big-brain/ui";
import { lateMissingText, plural } from "../lib/dashboard-format";
import { drilldown, linkName } from "../lib/drilldown";
import { LEVEL_WORD, meetingsByDay, weeklyLogged } from "../lib/dashboard-series";

export function Stats({ data }: { data: EntityDashboard }) {
  const { stats } = data;
  const now = Date.now();
  const byStatus = (status: DashboardProject["status"]) => data.projects.filter((p) => p.status === status).length;
  const behind = data.projects.filter((p) => p.status !== "on_track").length;
  const invited = data.team.filter((t) => t.status === "invited").length;
  const lastWeek = lateMissingText(stats.logBookLastWeek);

  const overdueByProject = new Map<string, { id: string; label: string; value: number }>();
  for (const card of data.overdueCards) {
    const row = overdueByProject.get(card.project.id) ?? { id: card.project.id, label: card.project.name, value: 0 };
    row.value += 1;
    overdueByProject.set(card.project.id, row);
  }
  const weeks = weeklyLogged(data);
  const days = meetingsByDay(data.meetings, now);
  const levels = (["member", "admin", "superadmin"] as const).map((level) => ({
    id: level,
    label: LEVEL_WORD[level],
    value: data.team.filter((t) => t.status === "active" && t.level === level).length,
  }));

  return (
    <section aria-label="Summary" className="-mx-4 flex snap-x snap-mandatory scroll-px-4 items-stretch gap-3 overflow-x-auto px-4 pb-2 max-sm:[&>*]:w-[82%] max-sm:[&>*]:shrink-0 max-sm:[&>*]:snap-start sm:mx-0 sm:grid sm:snap-none sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 md:grid-cols-3 xl:grid-cols-5">
      <StatCard
        label="Active projects"
        value={stats.activeProjects}
        icon={FolderKanban}
        href={drilldown.activeProjects()}
        linkLabel={linkName(stats.activeProjects, "active project")}
        footer={
          stats.activeProjects === 0 ? (
            <span className="bb-muted">None yet</span>
          ) : behind > 0 ? (
            <StatusTag tone="amber" icon={CircleAlert}>
              {behind} need attention
            </StatusTag>
          ) : (
            <StatusTag tone="done" icon={CircleCheck}>
              All on track
            </StatusTag>
          )
        }
        chart={
          stats.activeProjects > 0 ? (
            <MiniRanks
              keepOrder
              showMore={false}
              max={stats.activeProjects}
              label="Projects by status"
              rows={[
                { id: "on_track", label: "On track", value: byStatus("on_track"), tone: "success" },
                { id: "at_risk", label: "At risk", value: byStatus("at_risk"), tone: "attention" },
                { id: "behind", label: "Behind", value: byStatus("behind"), tone: "danger" },
              ]}
            />
          ) : null
        }
      />
      <StatCard
        label="Overdue cards"
        value={stats.overdueCards}
        icon={AlarmClock}
        tone={stats.overdueCards > 0 ? "danger" : "success"}
        href="#overdue-cards"
        linkLabel={linkName(stats.overdueCards, "overdue card")}
        footer={
          <span className="bb-muted">
            {stats.overdueCards > 0 ? `In ${plural(overdueByProject.size, "project")}` : "Everything on time"}
          </span>
        }
        chart={overdueByProject.size > 0 ? <MiniRanks rows={[...overdueByProject.values()]} colorBy="category" label="Overdue cards by project" showMore={false} /> : null}
      />
      <StatCard
        label="Log Book this week"
        value={stats.logBook.submitted}
        of={`/ ${stats.logBook.expected}`}
        icon={BookOpen}
        tone="accent"
        href={drilldown.logBook(stats.logBook.weekId, "submitted")}
        linkLabel={`${stats.logBook.submitted} of ${stats.logBook.expected} logs submitted this week, open the list`}
        footer={
          lastWeek ? (
            <>
              <span className="bb-sr">Last week: {lastWeek}</span>
              <span aria-hidden className="contents">
                {stats.logBookLastWeek.missing > 0 ? (
                  <StatusTag status="missing">{stats.logBookLastWeek.missing} missing</StatusTag>
                ) : null}
                {stats.logBookLastWeek.late > 0 ? <StatusTag status="late">{stats.logBookLastWeek.late} late</StatusTag> : null}
                <span className="bb-muted">last week</span>
              </span>
            </>
          ) : (
            <span className="bb-muted">Submitted, due Thu 11:59 PM</span>
          )
        }
        chart={
          weeks.length > 0 ? (
            <MiniBars
              bars={weeks.map((w) => {
                const share = w.counted > 0 ? w.logged / w.counted : 0;
                // Traffic light per week: green from 90% logged, amber from 60%, red below.
                return { id: w.id, label: w.label, value: share, tone: share >= 0.9 ? ("success" as const) : share >= 0.6 ? ("attention" as const) : ("danger" as const) };
              })}
              max={1}
              highlight={weeks.length - 1}
              formatValue={(share) => `${Math.round(share * 100)}% logged`}
              label={`Logged per week: ${weeks.map((w) => `${w.label} ${w.logged} of ${w.counted}`).join(", ")}`}
            />
          ) : null
        }
      />
      <StatCard
        label="Meetings"
        value={stats.meetingsThisWeek}
        icon={Calendar}
        tone="attention"
        href={drilldown.meetings()}
        linkLabel={linkName(stats.meetingsThisWeek, "meeting")}
        footer={<span className="bb-muted">Next 7 days</span>}
        chart={
          <MiniBars
            bars={days}
            colorBy="category"
            highlight={0}
            label={`Meetings per day, from today: ${days.map((d) => `${formatShortDayKey(d.id)} ${d.value}`).join(", ")}`}
          />
        }
      />
      <StatCard
        label="Team"
        value={stats.teamCount}
        icon={Users}
        tone="muted"
        href={drilldown.team()}
        linkLabel={linkName(stats.teamCount, "active person", "active people")}
        footer={<span className="bb-muted">{invited > 0 ? `Active, ${invited} invited` : "Active people"}</span>}
        chart={stats.teamCount > 0 ? <MiniRanks keepOrder showMore={false} colorBy="category" max={stats.teamCount} label="Active people by level" rows={levels} /> : null}
      />
    </section>
  );
}
