import type { GitOrganizerView, GitProject, Notification, Page, Project, ProjectNotice } from "@big-brain/types";
import { schema } from "@big-brain/db";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Each person's own order of projects and git projects, and the unread notifications behind the number on a project.

const TANVIR = "usr_tanvir"; // Superadmin
const FARHAN = "usr_farhan"; // Admin
const MISBAH = "usr_misbah"; // Member of some projects

const projects = async (as: string, query = "") => (await json<Page<Project>>("GET", `/api/v1/projects${query}`, { as })).items.map((p) => p.id);
const arrange = (as: string, ids: string[]) => call("PUT", "/api/v1/projects/order", { as, body: { ids } });

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(chatSeed);
});

describe("order of projects", () => {
  it("is each person's own, and holds when a project changes", async () => {
    const before = await projects(TANVIR);
    const others = await projects(FARHAN);
    const next = [before.at(-1)!, ...before.slice(0, -1)];
    expect((await arrange(TANVIR, next)).status).toBe(204);
    await call("PATCH", `/api/v1/projects/${before[1]}`, { as: TANVIR, body: { description: "Changed just now" } });
    expect(await projects(TANVIR)).toEqual(next);
    expect((await projects(FARHAN)).slice().sort()).toEqual(others.slice().sort());
    expect((await projects(FARHAN))[0]).toBe(before[1]);
  });

  it("arranges what a filter shows and leaves the rest in place", async () => {
    const all = await projects(TANVIR);
    const lab = await projects(TANVIR, "?entity=lab");
    expect(lab.length).toBeGreaterThan(1);
    await arrange(TANVIR, [...lab].reverse());
    const now = await projects(TANVIR);
    expect(now.filter((id) => lab.includes(id))).toEqual([...lab].reverse());
    expect(now.map((id) => (lab.includes(id) ? "lab" : id))).toEqual(all.map((id) => (lab.includes(id) ? "lab" : id)));
  });

  it("keeps a member to their own projects and refuses bad input", async () => {
    const mine = await projects(MISBAH);
    const foreign = (await projects(TANVIR)).find((id) => !mine.includes(id))!;
    expect((await arrange(MISBAH, [foreign, ...[...mine].reverse()])).status).toBe(204);
    expect(await projects(MISBAH)).toEqual([...mine].reverse());
    const saved = await db().select().from(schema.personalOrders).all();
    expect(saved.find((r) => r.userId === MISBAH)?.itemIds).not.toContain(foreign);
    expect((await arrange(MISBAH, [])).status).toBe(400);
    expect((await call("PUT", "/api/v1/projects/order", { body: { ids: mine } })).status).toBe(401);
  });
});

it("orders git projects for one person, and only with access", async () => {
  const made: string[] = [];
  for (const name of ["Alpha", "Beta", "Gamma"]) made.push((await json<GitProject>("POST", "/api/v1/git-organizer/projects", { as: TANVIR, body: { name }, status: 201 })).id);
  const names = async (as: string) => (await json<GitOrganizerView>("GET", "/api/v1/git-organizer", { as })).projects.map((p) => p.name);
  const put = (as: string) => call("PUT", "/api/v1/git-organizer/order", { as, body: { ids: [made[2], made[0], made[1]] } });
  expect((await put(TANVIR)).status).toBe(204);
  expect(await names(TANVIR)).toEqual(["Gamma", "Alpha", "Beta"]);
  expect(await names(FARHAN)).toEqual(["Alpha", "Beta", "Gamma"]);
  expect((await put(MISBAH)).status).toBe(403);
});

describe("notifications of projects", () => {
  const add = (id: string, link: string, userId = MISBAH) =>
    db().insert(schema.notifications).values({ id, userId, kind: "mention", payload: { title: id, link }, readAt: null, createdAt: Date.now() });
  const waiting = async (as = MISBAH) => (await json<{ items: ProjectNotice[] }>("GET", "/api/v1/me/notifications/projects", { as })).items.map((n) => n.id).filter((id) => id.startsWith("t_")).sort();

  it("lists unread ones about cards and chat only, for the person alone", async () => {
    await add("t_card", "/projects/board/?id=prj_scriptor&card=SCR-4");
    await add("t_card2", "/projects/board/?id=prj_scriptor&card=SCR-42");
    await add("t_chat", "/chat/?c=ch_scriptor");
    await add("t_reminder", "/chat/?c=ch_scriptor&m=9");
    await add("t_leave", "/leave/");
    await add("t_other", "/chat/?c=ch_scriptor", TANVIR);
    expect(await waiting()).toEqual(["t_card", "t_card2", "t_chat", "t_reminder"]);
  });

  it("clears a card's when it is opened, and a channel's when it is read", async () => {
    await call("POST", "/api/v1/me/notifications/read", { as: MISBAH, body: { link: "/projects/board/?id=prj_scriptor&card=SCR-4" } });
    expect(await waiting()).toEqual(["t_card2", "t_chat", "t_reminder"]);
    expect((await call("POST", "/api/v1/conversations/ch_scriptor/read", { as: MISBAH })).status).toBe(204);
    expect(await waiting()).toEqual(["t_card2"]);
    expect(await waiting(TANVIR)).toEqual(["t_other"]);
    const bell = await json<Page<Notification>>("GET", "/api/v1/me/notifications?filter=unread&limit=100", { as: MISBAH });
    expect(bell.items.some((n) => n.id === "t_leave")).toBe(true);
  });
});
