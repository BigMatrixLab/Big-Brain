"use client";

import { isFinishedLane } from "@big-brain/shared";
import Link from "next/link";
import type { AnchorHTMLAttributes } from "react";
import { AlarmClock, BookOpen, Calendar, CircleCheck, FileText, History, LayoutDashboard, ListChecks, MessageSquare, ScrollText, Settings, SquareKanban, UserCheck, Users, Wallet } from "lucide-react";

import type { Board, CardSummary, Project } from "@big-brain/types";
import { LinkTabs, MiniBars, MiniSplit, StatCard, StatusTag, type LinkTabItem } from "@big-brain/ui";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PageHeader, type PageCrumb } from "@/shell/page-header";
import { daysUntil } from "../lib/board";
import { entityLabel, joinNames, leadsOf, plural } from "../lib/project";

/** Sections of a project. Overview, Chat, Files, Meetings, Log Book, Money (Superadmins), Activity and Settings live on the project page; Tasks (the board, as lanes or a list) is its own page. */
export type ProjectSection = "overview" | "board" | "chat" | "files" | "notes" | "meetings" | "logbook" | "money" | "activity" | "settings";

/** Tab links keep the scroll position; the page below changes, not the header. */
function TabLink(props: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <Link {...props} scroll={false} />;
}

export function projectSectionHref(project: Pick<Project, "id">, section: ProjectSection): string {
  if (section === "board") return routes.board(project.id);
  if (section === "overview") return routes.project(project.id);
  return `${routes.project(project.id)}&tab=${section}`;
}

const ROLE_WORDS: Record<NonNullable<Project["myRole"]>, string | null> = { lead: "You lead it", overseer: "You oversee it", member: null };

/** ["Lab", "Led by Ayesha Rahman", "You oversee it"]: the header's readout. */
export function projectSubtitleParts(project: Project): string[] {
  const leads = leadsOf(project).map((m) => m.person.name);
  return [entityLabel(project.entityIds), leads.length ? `Led by ${joinNames(leads)}` : "No lead yet", project.myRole ? ROLE_WORDS[project.myRole] : null].filter(
    (part): part is string => Boolean(part),
  );
}

/** "Lab · Led by Ayesha Rahman · You oversee it". */
export function projectSubtitle(project: Project): string {
  return projectSubtitleParts(project).join(" · ");
}

const CRUMBS: PageCrumb[] = [{ label: "Projects", href: routes.projects }];

/**
 * The top of every project section, the board included: the name as the
 * page title, the entity and lead line, the description at full width, then
 * the tabs. The stat cards belong to the Overview tab (ProjectStats).
 */
export function ProjectHeader({ project, current }: { project: Project; current: ProjectSection }) {
  const { can } = useViewer();
  const onBoard = current === "board";
  const boardId = project.boards[0]?.id;
  const tabs: LinkTabItem[] = [
    { id: "overview", label: "Overview", icon: LayoutDashboard, href: projectSectionHref(project, "overview") },
    ...(boardId ? [{ id: "board", label: "Tasks", icon: SquareKanban, href: projectSectionHref(project, "board") }] : []),
    { id: "chat", label: "Chat", icon: MessageSquare, href: projectSectionHref(project, "chat") },
    { id: "files", label: "Files", icon: FileText, href: projectSectionHref(project, "files") },
    { id: "notes", label: "Notes", icon: ScrollText, href: projectSectionHref(project, "notes") },
    { id: "meetings", label: "Meetings", icon: Calendar, href: projectSectionHref(project, "meetings") },
    { id: "logbook", label: "Log Book", icon: BookOpen, href: projectSectionHref(project, "logbook") },
    ...(can("superadmin") ? [{ id: "money", label: "Money", icon: Wallet, href: projectSectionHref(project, "money") }] : []),
    { id: "activity", label: "Activity", icon: History, href: projectSectionHref(project, "activity") },
    ...(project.permissions.canManage ? [{ id: "settings", label: "Settings", icon: Settings, href: projectSectionHref(project, "settings") }] : []),
  ];

  return (
    <>
      <PageHeader
        title={project.name}
        navTitle={onBoard ? "Tasks" : undefined}
        breadcrumbs={onBoard ? [...CRUMBS, { label: project.name, href: routes.project(project.id) }] : CRUMBS}
        description={[
          ...projectSubtitleParts(project),
          // Superadmins only: the API leaves `origin` out for everyone else.
          project.origin ? (
            <Link key="origin" href={routes.fundCall(project.origin.fundCallId)} className="bb-link">
              Started from funding call {project.origin.title}
            </Link>
          ) : null,
        ]}
        summary={project.description || undefined}
      />
      <LinkTabs items={tabs} current={current} label="Project sections" linkAs={TabLink} className="mb-5" />
    </>
  );
}

/**
 * The Overview tab's four stat cards, as on the Dashboard: Open cards by lane,
 * Overdue against on time, Done with a progress bar, Your cards (yours, others', no owner).
 * Without a board it falls back to the project's own counts.
 */
export function ProjectStats({ project, board }: { project: Project; board: Board | null }) {
  const doneLanes = new Set((board?.lanes ?? []).filter(isFinishedLane).map((l) => l.id));
  const cards = board?.cards ?? [];
  const isDone = (c: CardSummary) => c.done || doneLanes.has(c.laneId);
  const total = cards.length;
  const done = cards.filter(isDone).length;
  const open = board ? total - done : project.openCardCount;
  const overdue = board ? cards.filter((c) => !isDone(c) && c.dueOn !== null && daysUntil(c.dueOn) < 0).length : project.overdueCardCount;
  const openLanes = (board?.lanes ?? []).filter((l) => !isFinishedLane(l));
  // Open cards that are the viewer's, and open cards nobody owns yet. The Team section below already lists the people.
  const { viewer } = useViewer();
  const openCards = cards.filter((c) => !isDone(c));
  const mine = openCards.filter((c) => c.assignees.some((a) => a.id === viewer.id)).length;
  const unassigned = openCards.filter((c) => c.assignees.length === 0).length;

  return (
      <section aria-label="At a glance" className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        <StatCard
          label="Open cards"
          value={open}
          icon={ListChecks}
          href={project.boards[0] ? projectSectionHref(project, "board") : undefined}
          footer={<span className="bb-muted">{project.boards[0] ? `On ${project.boards[0].name}` : "No board yet"}</span>}
          chart={
            openLanes.length > 0 ? (
              <MiniBars
                bars={openLanes.map((l) => ({ id: l.id, label: l.name, value: cards.filter((c) => c.laneId === l.id).length }))}
                label={`Open cards by lane: ${openLanes.map((l) => `${l.name} ${cards.filter((c) => c.laneId === l.id).length}`).join(", ")}`}
              />
            ) : null
          }
        />
        <StatCard
          label="Overdue"
          value={overdue}
          icon={AlarmClock}
          tone={overdue > 0 ? "danger" : "success"}
          className={overdue > 0 ? "bb-stat--alert" : undefined}
          footer={
            overdue > 0 ? (
              <span className="bb-muted">Past the due date</span>
            ) : (
              <StatusTag tone="done" icon={CircleCheck}>
                All on time
              </StatusTag>
            )
          }
          chart={
            open > 0 ? (
              <MiniSplit
                cells={20}
                parts={[
                  { id: "on-time", label: "On time", value: open - overdue, tone: "success" },
                  { id: "late", label: "Overdue", value: overdue, tone: "danger" },
                ]}
              />
            ) : null
          }
        />
        <StatCard
          label="Done"
          value={done}
          of={total > 0 ? `/ ${total}` : undefined}
          icon={CircleCheck}
          tone="success"
          footer={<span className="bb-muted">{total > 0 ? `${Math.round((done / total) * 100)}% of the board` : "No cards yet"}</span>}
          chart={
            total > 0 ? (
              <MiniSplit
                cells={20}
                legend={false}
                parts={[
                  { id: "done", label: "Done", value: done, tone: "success" },
                  { id: "open", label: "To do", value: open, tone: "muted" },
                ]}
              />
            ) : null
          }
        />
        <StatCard
          label="Your cards"
          value={mine}
          icon={UserCheck}
          tone="muted"
          href={project.boards[0] ? projectSectionHref(project, "board") : undefined}
          footer={
            <span className="bb-muted">
              {!board ? "No board yet" : unassigned > 0 ? `${unassigned} open ${unassigned === 1 ? "card has" : "cards have"} no owner` : "Every open card has an owner"}
            </span>
          }
          chart={
            open > 0 ? (
              <MiniSplit
                cells={20}
                parts={[
                  { id: "mine", label: "Yours", value: mine, tone: "success" },
                  { id: "others", label: "Others", value: open - mine - unassigned, tone: "muted" },
                  { id: "none", label: "No owner", value: unassigned, tone: "attention" },
                ]}
              />
            ) : null
          }
        />
      </section>
  );
}
