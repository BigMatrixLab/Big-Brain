import type { EntityDashboard, HomeSummary } from "@big-brain/types";
import { beforeAll, describe, expect, it } from "vitest";
import { seeds } from "../src/seed/index";
import { call, json, seedModule } from "./helpers";

describe("dashboards", () => {
  beforeAll(async () => {
    for (const [, seed] of seeds) await seedModule(seed);
  });

  it("builds Home for a Member, with no approvals", async () => {
    const home = await json<HomeSummary>("GET", "/api/v1/me/home", { as: "usr_misbah" });
    expect(home.approvals).toBeNull();
    expect(home.logBook).not.toBeNull();
    expect(Array.isArray(home.myCards)).toBe(true);
    expect(home.unreadNotifications).toBeGreaterThan(0);
  });

  it("gives the CEO no Log Book and Superadmins approvals", async () => {
    const home = await json<HomeSummary>("GET", "/api/v1/me/home", { as: "usr_monir" });
    expect(home.logBook).toBeNull();
    expect(home.approvals?.count).toBeGreaterThan(0);
  });

  it("refuses the entity dashboard to Members", async () => {
    const res = await call("GET", "/api/v1/dashboard?entity=all", { as: "usr_misbah" });
    expect(res.status).toBe(403);
  });

  it("hides finance from Admins", async () => {
    const d = await json<EntityDashboard>("GET", "/api/v1/dashboard?entity=all", { as: "usr_farhan" });
    expect(d.finance).toBeNull();
    expect(d.approvals).toBeNull();
    expect(d.recentDocuments).toBeNull();
    expect(d.projects.length).toBeGreaterThan(0);
    expect(d.logBook.people.some((r) => r.person.id === "usr_monir")).toBe(false);
  });

  it("shows finance to Superadmins and filters by entity", async () => {
    const all = await json<EntityDashboard>("GET", "/api/v1/dashboard?entity=all", { as: "usr_tanvir" });
    const lab = await json<EntityDashboard>("GET", "/api/v1/dashboard?entity=lab", { as: "usr_tanvir" });
    expect(all.finance?.funds.length).toBeGreaterThan(0);
    expect(lab.projects.every((p) => p.entityId === "lab")).toBe(true);
    expect(lab.team.length).toBeLessThan(all.team.length);
  });

  it("rejects an unknown entity", async () => {
    const res = await call("GET", "/api/v1/dashboard?entity=mars", { as: "usr_tanvir" });
    expect(res.status).toBe(400);
  });
});
