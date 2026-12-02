import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SearchResult } from "@big-brain/types";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockChat } from "./chat";
import { mockCardsSnapshot, resetMockProjects } from "./projects";

// The search mock (docs/01-product/connected-plan.md, Phase 4) applies the same visibility rules as the server.
//   Misbah (Member): Scriptor and Ledger Mobile, ch_devops. Nadia (Member): Monsoon and Bangla NLP. Rafi (Admin), Tanvir (Superadmin).

const api = createApiClient({ mode: "mock" });
const as = (viewerId: string) => setMockSettings({ viewerId });
const ofKind = (list: SearchResult[], kind: SearchResult["kind"]) => list.filter((r) => r.kind === kind);
const find = (q: string) => api.search.search(q);

beforeEach(() => {
  resetMockProjects();
  resetMockChat();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => resetMockSettings());

describe("search mock: the query", () => {
  it("is trimmed and needs 2 to 80 characters", async () => {
    for (const q of ["", "a", "  a  ", "x".repeat(81)]) await expect(find(q)).rejects.toMatchObject({ code: "invalid_input", status: 400 });
    await expect(find("  Scriptor ")).resolves.toBeTruthy();
    await expect(find("x".repeat(80))).resolves.toEqual([]);
  });

  it("follows the error scenario", async () => {
    setMockSettings({ scenario: "error" });
    await expect(find("Scriptor")).rejects.toMatchObject({ code: "server_error" });
  });
});

describe("search mock: visibility", () => {
  it("shows a Member their own projects and cards, not other projects'", async () => {
    expect(ofKind(await find("scriptor"), "project").map((r) => r.id)).toEqual(["prj_scriptor"]);
    expect(ofKind(await find("sensors"), "project")).toEqual([]);
    const own = mockCardsSnapshot().find((c) => c.projectId === "prj_scriptor")!;
    const other = mockCardsSnapshot().find((c) => c.projectId === "prj_monsoon")!;
    expect(ofKind(await find(own.ref), "card").map((r) => r.id)).toEqual([own.id]);
    expect(ofKind(await find(other.ref), "card")).toEqual([]);
    as("usr_rafi");
    expect(ofKind(await find(other.ref), "card").map((r) => r.id)).toEqual([other.id]);
  });

  it("lists an exact card reference first, and at most 8 per kind", async () => {
    const cards = mockCardsSnapshot().filter((c) => c.projectId === "prj_scriptor");
    const exact = cards[cards.length - 1]!;
    const results = ofKind(await find(exact.ref.toLowerCase()), "card");
    expect(results[0]?.id).toBe(exact.id);
    expect(results[0]?.href).toBe(`/projects/board/?id=prj_scriptor&card=${exact.ref}`);
    as("usr_tanvir");
    expect(ofKind(await find("ca"), "card").length).toBeLessThanOrEqual(8);
  });

  it("shows funds and funding calls to a Superadmin only", async () => {
    as("usr_tanvir");
    expect(ofKind(await find("Lab research grant"), "fund").map((r) => r.title)).toEqual(["Lab research grant 2026"]);
    expect(ofKind(await find("round 9"), "funding_call").map((r) => r.id)).toEqual(["opp_innovation9"]);
    for (const who of ["usr_misbah", "usr_rafi"]) {
      as(who);
      expect(ofKind(await find("Lab research grant"), "fund")).toEqual([]);
      expect(ofKind(await find("round 9"), "funding_call")).toEqual([]);
    }
  });

  it("finds channels the viewer can read, never DMs", async () => {
    expect(ofKind(await find("devops"), "channel").map((r) => r.title)).toEqual(["#devops"]);
    expect(ofKind(await find("hiring"), "channel")).toEqual([]);
    as("usr_ayesha");
    expect(ofKind(await find("hiring"), "channel").map((r) => r.id)).toEqual(["ch_lab_hiring"]);
  });

  it("finds only people whose profile the viewer may open", async () => {
    expect(ofKind(await find("Farhan"), "person")).toEqual([]);
    expect(ofKind(await find("Misbah"), "person").map((r) => r.id)).toEqual(["usr_misbah"]);
    as("usr_ayesha");
    expect(ofKind(await find("Nadia"), "person").map((r) => r.id)).toEqual(["usr_nadia"]);
    expect(ofKind(await find("Farhan"), "person")).toEqual([]);
    as("usr_rafi");
    expect(ofKind(await find("farhan@"), "person").map((r) => r.id)).toEqual(["usr_farhan"]);
  });

  it("finds documents: a Member's own, an Admin's all, each with its home page", async () => {
    const own = ofKind(await find("BMS/HR/2026/0137"), "document");
    expect(own).toEqual([expect.objectContaining({ id: "doc_s04", subtitle: "BMS/HR/2026/0137", href: "/documents/" })]);
    expect(ofKind(await find("BMS/HR/2026/0096"), "document")).toEqual([]);
    as("usr_farhan");
    expect(ofKind(await find("BMS/HR/2026/0096"), "document")).toEqual([expect.objectContaining({ id: "doc_s05", href: "/documents/hub/?id=doc_s05" })]);
  });

  it("finds meetings the viewer can see, once per series", async () => {
    const hits = ofKind(await find("sprint review"), "meeting");
    expect(hits.map((r) => r.id)).toContain("mtg_scr_review_1112");
    expect(new Set(hits.map((r) => r.id.split("__")[0])).size).toBe(hits.length);
    expect(ofKind(await find("calibration"), "meeting")).toEqual([]);
  });

  it("lists kinds in the fixed order", async () => {
    as("usr_tanvir");
    const order = ["person", "project", "card", "meeting", "channel", "document", "fund", "funding_call"];
    const seen = [...new Set((await find("er")).map((r) => r.kind))];
    expect(seen).toEqual(order.filter((k) => seen.includes(k as SearchResult["kind"])));
  });
});
