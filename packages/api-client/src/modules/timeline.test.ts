import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TimelinePage } from "@big-brain/types";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockChat } from "./chat";
import { resetMockProjects } from "./projects";

// The timeline mock (docs/01-product/connected-plan.md, Phase 4) applies the server's visibility rules per source.
//   Tanvir (Superadmin), Rafi (Admin), Ayesha (Member, Lead of Monsoon), Misbah (Member: Scriptor and Ledger Mobile), Nadia (Member: Monsoon, Bangla NLP).

const api = createApiClient({ mode: "mock" });
const as = (viewerId: string) => setMockSettings({ viewerId });
const kinds = (page: TimelinePage) => [...new Set(page.events.map((e) => e.kind))].sort();
const BIG = { limit: 100 };

beforeEach(() => {
  resetMockProjects();
  resetMockChat();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_tanvir" });
});
afterEach(() => resetMockSettings());

describe("timeline mock: project", () => {
  it("gives members card events only and a Superadmin the project's expense requests too", async () => {
    as("usr_nadia");
    expect(kinds(await api.timeline.project("prj_monsoon", BIG))).toEqual(["card"]);
    as("usr_tanvir");
    expect(kinds(await api.timeline.project("prj_monsoon", BIG))).toEqual(["card", "finance"]);
  });

  it("is forbidden for an outsider and not found for a missing project", async () => {
    as("usr_misbah");
    await expect(api.timeline.project("prj_monsoon")).rejects.toMatchObject({ status: 403 });
    as("usr_tanvir");
    await expect(api.timeline.project("prj_missing")).rejects.toMatchObject({ status: 404 });
  });

  it("pages newest first with no duplicates and no gaps", async () => {
    const all = await api.timeline.project("prj_monsoon", BIG);
    expect(all.nextCursor).toBeNull();
    const times = all.events.map((e) => Date.parse(e.at));
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    const walked: string[] = [];
    let cursor: string | null = null;
    do {
      const next: TimelinePage = await api.timeline.project("prj_monsoon", { limit: 3, before: cursor ?? undefined });
      walked.push(...next.events.map((e) => e.id));
      cursor = next.nextCursor;
    } while (cursor);
    expect(walked).toEqual(all.events.map((e) => e.id));
    expect(new Set(walked).size).toBe(walked.length);
  });

  it("rejects a bad cursor and a bad limit", async () => {
    await expect(api.timeline.project("prj_monsoon", { before: "nope" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.timeline.project("prj_monsoon", { limit: 0 })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.timeline.project("prj_monsoon", { limit: 101 })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("follows the error scenario", async () => {
    setMockSettings({ scenario: "error" });
    await expect(api.timeline.project("prj_monsoon")).rejects.toMatchObject({ code: "server_error" });
  });
});

describe("timeline mock: person", () => {
  it("shows a Superadmin and the person their finance and leave events, and an Admin cards only", async () => {
    const own = async (who: string) => {
      as(who);
      return kinds(await api.timeline.person("usr_nadia", BIG));
    };
    expect(await own("usr_tanvir")).toEqual(expect.arrayContaining(["card", "finance"]));
    expect(await own("usr_nadia")).toEqual(expect.arrayContaining(["card", "finance"]));
    expect(await own("usr_rafi")).toEqual(["card"]);
  });

  it("is not found for someone who may not open the profile", async () => {
    as("usr_misbah");
    await expect(api.timeline.person("usr_nadia")).rejects.toMatchObject({ code: "not_found", status: 404 });
  });

  it("shows a project Lead only card events from projects they share", async () => {
    as("usr_ayesha");
    const page = await api.timeline.person("usr_nadia", BIG);
    expect(kinds(page)).toEqual(["card"]);
    const shared = new Set(page.events.map((e) => e.href?.match(/id=([^&]+)/)?.[1]));
    expect(shared.has("prj_monsoon") || shared.has("prj_bangla_nlp")).toBe(true);
  });

  it("pages the same way", async () => {
    const all = await api.timeline.person("usr_nadia", BIG);
    expect(all.events.length).toBeGreaterThan(3);
    const first = await api.timeline.person("usr_nadia", { limit: 3 });
    const second = await api.timeline.person("usr_nadia", { limit: 3, before: first.nextCursor ?? undefined });
    expect([...first.events, ...second.events].map((e) => e.id)).toEqual(all.events.slice(0, 6).map((e) => e.id));
  });
});
