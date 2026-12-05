"use client";

import Link from "next/link";
import { CircleCheck, FolderKanban, Banknote, ListChecks } from "lucide-react";
import type { PersonWork } from "@big-brain/types";
import { formatDayKey } from "@big-brain/shared";
import { Alert, EmptyState, Panel, StatusTag, cx } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { ROW_LINK } from "@/modules/dashboards/components/pieces";
import { MetaChip } from "@/modules/logbook/components/meta-chip";
import { PROJECT_ROLE_LABEL } from "@/modules/projects/lib/project";
import { TabData } from "./profile-parts";

export function WorkTab({ personId, first }: { personId: string; first: string }) {
  const work = useResource(() => api.people.profileWork(personId), [personId]);
  return (
    <TabData resource={work} label="their work">
      {(data) => <WorkBody work={data} first={first} />}
    </TabData>
  );
}

function WorkBody({ work, first }: { work: PersonWork; first: string }) {
  return (
    <div className="flex flex-col gap-5">
      {work.sharedOnly ? (
        <Alert tone="info" title="Shared projects only">
          You see the projects you and {first} are both on.
        </Alert>
      ) : null}
      <div className="bb-split grid grid-cols-1 items-start gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          <Panel title="Open cards" icon={ListChecks} meta={`${work.cardsByProject.reduce((n, g) => n + g.cards.length, 0)} open`}>
            {work.cardsByProject.length === 0 ? (
              <EmptyState icon={CircleCheck} title="No open cards" headingLevel={4}>
                {first} has nothing assigned in these projects.
              </EmptyState>
            ) : (
              <div className="flex flex-col gap-4">
                {work.cardsByProject.map((group) => (
                  <section key={group.project.id} aria-label={`${group.project.name} cards`}>
                    <h4 className="bb-label m-0 mb-1 px-3">
                      <Link href={routes.project(group.project.id)} className="bb-link">
                        {group.project.name}
                      </Link>
                    </h4>
                    <ul className="m-0 flex list-none flex-col p-0">
                      {group.cards.map((card) => (
                        <li key={card.id}>
                          <Link href={routes.board(group.project.id, card.reference)} className={cx(ROW_LINK, "flex-wrap")}>
                            <span className="bb-mono type-meta text-text-muted">{card.reference}</span>
                            <span className="bb-row__title type-ui min-w-0 flex-1 basis-40 font-semibold">{card.title}</span>
                            <span className="flex flex-wrap items-center gap-1.5">
                              <MetaChip>{card.laneName}</MetaChip>
                              {card.overdue ? <StatusTag status="late">Overdue</StatusTag> : null}
                              {card.dueOn ? <span className="bb-muted type-meta">Due {formatDayKey(card.dueOn)}</span> : null}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
          </Panel>
          {work.fundCalls ? (
            <Panel title="Fund calls" icon={Banknote} meta={`${work.fundCalls.length} open`}>
              {work.fundCalls.length === 0 ? (
                <EmptyState icon={Banknote} title="No open fund calls" headingLevel={4}>
                  {first} does not own or work on any open funding call.
                </EmptyState>
              ) : (
                <ul className="m-0 flex list-none flex-col p-0" aria-label="Fund calls">
                  {work.fundCalls.map((call) => (
                    <li key={call.id}>
                      <Link href={`${routes.fundTracker}?card=${encodeURIComponent(call.id)}`} className={cx(ROW_LINK, "flex-wrap")}>
                        <span className="flex min-w-0 flex-1 basis-40 flex-col gap-0.5">
                          <span className="bb-row__title type-ui font-semibold">{call.title}</span>
                          <span className="bb-row__meta bb-muted type-meta">{call.funder}</span>
                        </span>
                        <MetaChip>{call.role === "owner" ? "Owner" : "Team"}</MetaChip>
                        {call.closesOn ? <span className="bb-muted type-meta">Closes {formatDayKey(call.closesOn)}</span> : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          ) : null}
        </div>
        <Panel title="Projects" icon={FolderKanban} meta={`${work.projects.length}`}>
          {work.projects.length === 0 ? (
            <EmptyState icon={FolderKanban} title="No projects" headingLevel={4}>
              {first} is not on any project{work.sharedOnly ? " you share" : ""}.
            </EmptyState>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0" aria-label="Project list">
              {work.projects.map((p) => (
                <li key={p.id}>
                  <Link href={routes.project(p.id)} className={cx(ROW_LINK, "flex-wrap")}>
                    <span className="flex min-w-0 flex-1 basis-32 flex-col gap-0.5">
                      <span className="bb-row__title type-ui font-semibold">{p.name}</span>
                      <span className="bb-row__meta bb-muted type-meta">
                        {p.key} · {p.openCards} open {p.openCards === 1 ? "card" : "cards"}
                      </span>
                    </span>
                    <MetaChip>{PROJECT_ROLE_LABEL[p.role]}</MetaChip>
                    {p.status === "archived" ? <MetaChip>Archived</MetaChip> : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
