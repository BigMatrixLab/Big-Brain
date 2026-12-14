import type { AuditEntry, FundOpportunity, FundOpportunityDetail, FundTrackerAccess, Page, Person, SearchResult } from "@big-brain/types";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as financeSeed } from "../src/modules/finance/seed";
import { clock } from "../src/modules/finance/rules";
import { seed as trackerSeed } from "../src/modules/fund-tracker/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, json, seedModule, seedPeople } from "./helpers";

// Fund tracker access: Superadmins choose which Members and Admins use it. Those people add, edit, move, archive
// and restore calls and their files; approving (it opens a fund in Finance) and choosing who has access stay with
// Superadmins.

const TANVIR = "usr_tanvir";
const FARHAN = "usr_farhan";
const MISBAH = "usr_misbah";
const KARIM = "usr_karim";

const card = { title: "Access test call", funder: "Open data trust", type: "grant", entityId: "lab", amountPoisha: 1_00_000_00, closesOn: "2026-12-20" };
const setAccess = (as: string, userIds: string[]) => call("PUT", "/api/v1/fund-tracker/access", { as, body: { userIds } });

beforeAll(async () => {
  clock.now = () => Date.parse("2026-11-18T04:30:00Z");
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(financeSeed);
  await seedModule(trackerSeed);
});

describe("choosing who uses the Fund tracker", () => {
  it("is for Superadmins, who are not on the list because they always have it", async () => {
    expect((await call("GET", "/api/v1/fund-tracker/access", { as: FARHAN })).status).toBe(403);
    expect((await setAccess(MISBAH, [MISBAH])).status).toBe(403);
    const view = await json<FundTrackerAccess>("GET", "/api/v1/fund-tracker/access", { as: TANVIR });
    expect(view.people).toEqual([]);
    expect(view.candidates.map((p) => p.id)).toEqual(expect.arrayContaining([MISBAH, FARHAN]));
    expect(view.candidates.map((p) => p.id)).not.toContain(TANVIR);
    expect((await setAccess(TANVIR, ["usr_monir"])).status).toBe(400);
    expect((await setAccess(TANVIR, ["usr_nobody"])).status).toBe(404);
  });

  it("lets a chosen Member work on calls, but not approve them or change who has access", async () => {
    expect((await call("GET", "/api/v1/fund-opportunities", { as: MISBAH })).status).toBe(403);
    const after = await json<FundTrackerAccess>("PUT", "/api/v1/fund-tracker/access", { as: TANVIR, body: { userIds: [MISBAH] } });
    expect(after.people.map((p) => p.id)).toEqual([MISBAH]);
    // Their profile says so, which is what shows them the page.
    expect((await json<Person>("GET", "/api/v1/me", { as: MISBAH })).fundTrackerAccess).toBe(true);

    const board = await json<FundOpportunity[]>("GET", "/api/v1/fund-opportunities", { as: MISBAH });
    expect(board.length).toBeGreaterThan(0);
    const made = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities", { as: MISBAH, body: card });
    await json<FundOpportunity>("PATCH", `/api/v1/fund-opportunities/${made.id}`, { as: MISBAH, body: { ...card, title: "Access test call, edited" } });
    const moved = await json<FundOpportunity>("POST", `/api/v1/fund-opportunities/${made.id}/move`, { as: MISBAH, body: { stage: "applying" } });
    expect(moved.stage).toBe("applying");
    const detail = await json<FundOpportunityDetail>("POST", `/api/v1/fund-opportunities/${made.id}/files`, {
      as: MISBAH,
      body: { kind: "call", file: { name: "call.pdf", contentType: "application/pdf", sizeBytes: 1200 } },
    });
    expect(detail.files).toHaveLength(1);
    expect((await call("DELETE", `/api/v1/fund-opportunities/${made.id}`, { as: MISBAH })).status).toBe(204);
    await json("POST", `/api/v1/fund-opportunities/${made.id}/restore`, { as: MISBAH });

    // Search finds calls for them now.
    const hits = await json<SearchResult[]>("GET", `/api/v1/search?q=${encodeURIComponent("Access test")}`, { as: MISBAH });
    expect(hits.some((h) => h.id === made.id)).toBe(true);

    // Approving opens a fund in Finance: Superadmins only.
    const approve = await call("POST", `/api/v1/fund-opportunities/${made.id}/approve`, { as: MISBAH, body: { totalPoisha: 1, startsOn: "2026-12-01", endsOn: "2027-11-30" } });
    expect(approve.status).toBe(403);
    expect((await setAccess(MISBAH, [MISBAH, KARIM])).status).toBe(403);

    // Someone without access still gets nothing.
    expect((await call("GET", "/api/v1/fund-opportunities", { as: KARIM })).status).toBe(403);
    expect((await json<SearchResult[]>("GET", `/api/v1/search?q=${encodeURIComponent("Access test")}`, { as: KARIM })).some((h) => h.id === made.id)).toBe(false);
  });

  it("takes it away at once when removed, and both changes are audited", async () => {
    await json("PUT", "/api/v1/fund-tracker/access", { as: TANVIR, body: { userIds: [] } });
    expect((await call("GET", "/api/v1/fund-opportunities", { as: MISBAH })).status).toBe(403);
    expect((await json<Person>("GET", "/api/v1/me", { as: MISBAH })).fundTrackerAccess).toBeUndefined();
    const log = await json<Page<AuditEntry>>("GET", "/api/v1/audit-log?limit=100", { as: TANVIR });
    const entries = log.items.filter((e) => e.action === "finance.fund_tracker_access_changed");
    expect(entries.length).toBeGreaterThanOrEqual(2);
    expect(entries.map((e) => e.details).join(" ")).toMatch(/Gave the Fund tracker to .*Misbah|Took the Fund tracker from .*Misbah/);
  });
});
