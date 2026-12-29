import { beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { setMockSettings } from "../mock/scenario";
import { resetGitOrganizerMock } from "./git-organizer";

const api = createApiClient({ mode: "mock" });
const as = (viewerId: string) => setMockSettings({ viewerId, delayMs: 0, scenario: "normal" } as never);

beforeEach(() => {
  resetGitOrganizerMock();
  as("usr_tanvir");
});

describe("git organizer mock", () => {
  it("files, archives and restores like the API", async () => {
    const made = await api.gitOrganizer.createProject({ name: "Ledger" });
    const repo = (await api.gitOrganizer.view()).repositories.find((r) => r.name === "ledger-mobile")!;
    await api.gitOrganizer.place([repo.id], made.id);
    const placeOf = async () => (await api.gitOrganizer.view()).repositories.find((r) => r.id === repo.id)?.gitProjectId;
    expect(await placeOf()).toBe(made.id);
    await api.gitOrganizer.archiveProject(made.id);
    expect(await placeOf()).toBeNull();
    await api.gitOrganizer.restoreProject(made.id);
    expect(await placeOf()).toBe(made.id);
  });

  it("lets a Superadmin give it to a Member and take it from an Admin", async () => {
    const { people } = await api.gitOrganizer.access();
    await api.gitOrganizer.setAccess([...people.map((p) => p.id).filter((id) => id !== "usr_farhan"), "usr_misbah"]);
    as("usr_misbah");
    expect((await api.people.me()).gitOrganizerAccess).toBe(true);
    await expect(api.gitOrganizer.view()).resolves.toBeDefined();
    as("usr_farhan");
    expect((await api.people.me()).gitOrganizerAccess).toBe(false);
    await expect(api.gitOrganizer.view()).rejects.toMatchObject({ code: "forbidden" });
  });
});
