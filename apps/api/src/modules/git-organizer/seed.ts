import { gitOrganizerFixtures } from "@big-brain/api-client/modules/git-organizer";
import { schema } from "@big-brain/db";
import { seedRows, type ModuleSeed } from "../../seed/types";

/** Demo repositories and git projects, the same as the api-client mock's. */
export const seed: ModuleSeed = async () => {
  const at = Date.parse("2026-09-01T04:00:00Z");
  const { projects, repositories } = gitOrganizerFixtures();
  return [
    seedRows(
      schema.gitProjects,
      projects.map((p) => ({ id: p.id, name: p.name, description: p.description, opsProjectId: p.opsProject?.id ?? null, createdAt: at, updatedAt: at, createdBy: "usr_tanvir" })),
    ),
    seedRows(
      schema.gitRepositories,
      repositories.map(({ private: isPrivate, archived: isArchived, fork: isFork, pushedAt, missingSince, ...r }) => ({
        ...r,
        isPrivate,
        isArchived,
        isFork,
        pushedAt: pushedAt ? Date.parse(pushedAt) : null,
        missingSince: missingSince ? Date.parse(missingSince) : null,
        firstSeenAt: at,
      })),
    ),
  ];
};
