"use client";

import Link from "next/link";
import { FolderGit2 } from "lucide-react";
import { Chip, Panel } from "@big-brain/ui";
import { api } from "@/shared/api/client";
import { useResource } from "@/shared/data/use-resource";
import { canUseGitOrganizerPage, routes } from "@/shared/nav/routes";
import { useViewer } from "@/shared/session/viewer";
import { countWords, ENVIRONMENT_LABEL, VERSION_LABEL } from "../lib/organizer";
import { RepositoryName } from "./repository-row";

/** On a project's Overview: the repositories of the git projects linked to it. Nothing when there are none, or for people without access. */
export function LinkedRepositories({ projectId }: { projectId: string }) {
  const { viewer } = useViewer();
  const allowed = canUseGitOrganizerPage(viewer);
  const linked = useResource(() => (allowed ? api.gitOrganizer.linked(projectId) : Promise.resolve([])), [projectId, allowed]);
  if (linked.status !== "ready" || linked.data.length === 0) return null;
  return (
    <>
      {linked.data.map((p) => (
        <Panel
          key={p.id}
          title={`Repositories: ${p.name}`}
          icon={FolderGit2}
          headingLevel={2}
          meta={countWords(p.repositories.length)}
          actions={
            <Link href={routes.gitProject(p.id)} className="bb-btn bb-btn--secondary bb-btn--sm">
              Open in Git Organizer
            </Link>
          }
        >
          {p.repositories.length === 0 ? (
            <p className="bb-muted m-0">No repositories in it yet.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {p.repositories.map((r) => (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-2">
                  <RepositoryName repository={r} />
                  <span className="flex flex-wrap gap-1.5">
                    {r.environment ? <Chip label={ENVIRONMENT_LABEL[r.environment]} /> : null}
                    {r.version ? <Chip label={VERSION_LABEL[r.version]} /> : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      ))}
    </>
  );
}
