"use client";

import { useState } from "react";
import Link from "next/link";
import { BookOpen } from "lucide-react";
import type { Project, ProjectLogbookMention } from "@big-brain/types";
import { EmptyState, Panel, SegmentedControl } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { PersonLink } from "@/shared/people/person-link";
import { logBookHref } from "@/modules/logbook/lib/hrefs";
import { weekName, weekRange } from "@/modules/logbook/lib/week-format";
import { TabData } from "@/modules/people/components/profile/profile-parts";
import { groupMentionsByWeek, splitReferences } from "../../lib/hub";
import { plural } from "../../lib/project";
import { PersonName } from "../bits";

const WEEK_CHOICES = ["4", "8", "12"] as const;
type WeekChoice = (typeof WEEK_CHOICES)[number];

/** The Log Book tab: lines from submitted Log Books that name this project's cards, newest week first. */
export function ProjectLogbookTab({ project }: { project: Project }) {
  const [choice, setChoice] = useState<WeekChoice>("4");
  const weeks = Number(choice);
  const mentions = useResource(() => api.projects.logbookMentions(project.id, { weeks }), [project.id, weeks]);

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl<WeekChoice>
        label="Weeks to show"
        className="self-start"
        value={choice}
        onValueChange={setChoice}
        options={WEEK_CHOICES.map((w) => ({ value: w, label: `${w} weeks` }))}
      />
      <TabData resource={mentions} label="the Log Book lines">
        {(data) =>
          data.items.length === 0 ? (
            <EmptyState icon={BookOpen} title="No Log Book lines name this project's cards" panel headingLevel={2}>
              Submitted Log Books from the last {weeks} weeks that mention a card such as {project.key}-1 show here.
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-4">
              {groupMentionsByWeek(data.items).map((group) => (
                <Panel key={group.weekId} title={weekName(group.weekId)} icon={BookOpen} headingLevel={2} meta={`${weekRange(group.weekId)} · ${plural(group.items.length, "line")}`}>
                  <ul className="m-0 flex list-none flex-col p-0" aria-label={`${weekName(group.weekId)} lines`}>
                    {group.items.map((item) => (
                      <MentionRow key={`${item.weekId}-${item.lineId}`} item={item} projectId={project.id} />
                    ))}
                  </ul>
                </Panel>
              ))}
            </div>
          )
        }
      </TabData>
    </div>
  );
}

function MentionRow({ item, projectId }: { item: ProjectLogbookMention; projectId: string }) {
  const { viewer, can } = useViewer();
  // Only the author and Admins may open a Log Book week; for anyone else the week is plain text.
  const canOpenWeek = viewer.id === item.person.id || can("admin");
  const week = weekName(item.weekId);
  return (
    <li className="flex min-h-11 flex-col justify-center gap-1 border-t border-separator py-2 first:border-t-0">
      <span className="type-ui text-text">
        {splitReferences(item.line, item.references).map((part, i) =>
          part.ref ? (
            <Link key={i} href={routes.board(projectId, part.ref)} className="bb-link bb-mono">
              {part.text}
            </Link>
          ) : (
            <span key={i}>{part.text}</span>
          ),
        )}
      </span>
      <span className="bb-rowmeta bb-muted type-meta flex flex-wrap items-center gap-x-2 gap-y-1">
        <PersonName person={item.person} />
        <span aria-hidden>·</span>
        {canOpenWeek ? (
          <Link href={logBookHref({ weekId: item.weekId, personId: item.person.id === viewer.id ? undefined : item.person.id })} className="bb-link">
            Open {week}
          </Link>
        ) : (
          <span>{week}</span>
        )}
      </span>
    </li>
  );
}
