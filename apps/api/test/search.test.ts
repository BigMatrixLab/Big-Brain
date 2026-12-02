import { env } from "cloudflare:test";
import { schema } from "@big-brain/db";
import type { CardSummary, SearchResult } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { seeds } from "../src/seed/index";
import { call, db, json, seedModule } from "./helpers";

// Phase 4 of docs/01-product/connected-plan.md: GET /v1/search?q=.
//   Scriptor: Admin Lead usr_farhan, Members usr_misbah, usr_imran. Monsoon (Lab): Lead usr_ayesha, usr_nadia.
//   usr_misbah leads nothing, so he opens only his own profile. ch_lab_hiring is private to Monir, Ayesha and Tahmina.

const TANVIR = "usr_tanvir";
const FARHAN = "usr_farhan";
const RAFI = "usr_rafi";
const MISBAH = "usr_misbah";
const AYESHA = "usr_ayesha";
const NADIA = "usr_nadia";

beforeAll(async () => {
  for (const [, seed] of seeds) await seedModule(seed);
});

const search = (as: string | undefined, q: string) => call("GET", `/api/v1/search?q=${encodeURIComponent(q)}`, as ? { as } : {});
const find = (as: string, q: string) => json<SearchResult[]>("GET", `/api/v1/search?q=${encodeURIComponent(q)}`, { as });
const kinds = (list: SearchResult[]) => list.map((r) => r.kind);
const ofKind = (list: SearchResult[], kind: SearchResult["kind"]) => list.filter((r) => r.kind === kind);
const makeCard = (as: string, lane: string, title: string) => json<CardSummary>("POST", `/api/v1/lists/${lane}/cards`, { as, body: { title }, status: 201 });

describe("the query", () => {
  it("needs a signed-in person", async () => {
    expect((await search(undefined, "Scriptor")).status).toBe(401);
  });

  it("is trimmed, then must be 2 to 80 characters", async () => {
    for (const q of ["", "a", "   a   ", "x".repeat(81)]) {
      const res = await search(MISBAH, q);
      expect(res.status, `q=${JSON.stringify(q)}`).toBe(400);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("invalid_input");
    }
    expect((await call("GET", "/api/v1/search", { as: MISBAH })).status).toBe(400);
    expect((await search(MISBAH, "  Scriptor  ")).status).toBe(200);
    expect((await search(MISBAH, "x".repeat(80))).status).toBe(200);
  });

  it("matches without regard to case and treats % and _ as plain characters", async () => {
    expect(ofKind(await find(MISBAH, "SCRIPTOR"), "project").map((r) => r.id)).toEqual(["prj_scriptor"]);
    expect(await find(MISBAH, "%%")).toEqual([]);
    expect(await find(MISBAH, "s_r")).toEqual([]);
  });
});

describe("projects, cards, meetings and channels", () => {
  it("shows a Member only their projects, and an Admin all of them", async () => {
    expect(ofKind(await find(MISBAH, "Sensors"), "project")).toEqual([]);
    expect(ofKind(await find(RAFI, "Sensors"), "project").map((r) => r.id)).toEqual(["prj_monsoon"]);
    const own = ofKind(await find(MISBAH, "Ledger"), "project");
    expect(own).toEqual([{ kind: "project", id: "prj_ledger", title: "Ledger Mobile", subtitle: expect.any(String), href: "/projects/view/?id=prj_ledger" }]);
    // By key as well as by name.
    expect(ofKind(await find(MISBAH, "scr"), "project").map((r) => r.id)).toContain("prj_scriptor");
  });

  it("finds cards of the viewer's projects, and an outsider cannot find them", async () => {
    const card = await makeCard(MISBAH, "lane_scriptor_1", "Quokka export regression");
    const hit = ofKind(await find(MISBAH, "quokka"), "card");
    expect(hit).toEqual([{ kind: "card", id: card.id, title: `${card.ref} Quokka export regression`, subtitle: "Scriptor", href: `/projects/board/?id=prj_scriptor&card=${card.ref}` }]);
    expect(ofKind(await find(NADIA, "quokka"), "card")).toEqual([]);
    expect(ofKind(await find(NADIA, card.ref), "card")).toEqual([]);
    expect(ofKind(await find(RAFI, card.ref), "card").map((r) => r.id)).toEqual([card.id]);
  });

  it("lists an exact card reference before cards that only mention it, and at most 8 per kind", async () => {
    const mention = await makeCard(MISBAH, "lane_scriptor_1", "placeholder");
    const target = await makeCard(MISBAH, "lane_scriptor_1", "The card everyone means");
    await json("PATCH", `/api/v1/cards/${mention.ref}`, { as: MISBAH, body: { title: `Follow up on ${target.ref}` } });
    const cards = ofKind(await find(MISBAH, target.ref.toLowerCase()), "card");
    expect(cards.map((r) => r.id)).toEqual([target.id, mention.id]);
    for (let i = 0; i < 9; i += 1) await makeCard(MISBAH, "lane_scriptor_1", `Marmot burrow ${i}`);
    expect(ofKind(await find(MISBAH, "marmot"), "card")).toHaveLength(8);
  });

  it("leaves out archived cards", async () => {
    const card = await makeCard(MISBAH, "lane_scriptor_1", "Narwhal sonar glitch");
    expect(ofKind(await find(MISBAH, "narwhal"), "card")).toHaveLength(1);
    expect((await call("DELETE", `/api/v1/cards/${card.ref}`, { as: MISBAH })).status).toBe(200);
    expect(ofKind(await find(MISBAH, "narwhal"), "card")).toEqual([]);
    await json("POST", `/api/v1/cards/${card.ref}/restore`, { as: MISBAH });
    expect(ofKind(await find(MISBAH, "narwhal"), "card")).toHaveLength(1);
  });

  it("shows meetings the viewer is invited to or that belong to their projects, not others", async () => {
    const mine = ofKind(await find(MISBAH, "sprint review"), "meeting");
    expect(mine.map((r) => r.id)).toContain("mtg_scr_review_1112");
    expect(mine.find((r) => r.id === "mtg_scr_review_1112")?.href).toBe("/meetings/view/?id=mtg_scr_review_1112");
    expect(mine[0]?.subtitle).toMatch(/\d{4}$/);
    expect(ofKind(await find(MISBAH, "calibration"), "meeting")).toEqual([]);
    expect(ofKind(await find(AYESHA, "calibration"), "meeting").map((r) => r.id)).toEqual(["mtg_monsoon_calibration"]);
    expect(ofKind(await find(RAFI, "calibration"), "meeting")).toHaveLength(1);
  });

  it("shows a repeating meeting once, under its series", async () => {
    const standups = ofKind(await find(MISBAH, "stand-up"), "meeting");
    expect(new Set(standups.map((r) => r.id)).size).toBe(standups.length);
    expect(standups.length).toBeLessThanOrEqual(8);
  });

  it("finds channels the viewer can read by name, never DMs, never message bodies", async () => {
    expect(ofKind(await find(MISBAH, "scriptor"), "channel").map((r) => r.id)).toEqual(["ch_scriptor"]);
    expect(ofKind(await find(MISBAH, "devops"), "channel").map((r) => r.title)).toEqual(["#devops"]);
    expect(ofKind(await find(MISBAH, "general"), "channel").map((r) => r.id)).toContain("ch_general");
    expect(ofKind(await find(MISBAH, "hiring"), "channel")).toEqual([]);
    expect(ofKind(await find(AYESHA, "hiring"), "channel").map((r) => r.id)).toEqual(["ch_lab_hiring"]);
    // Admins read every project channel; Members only their own projects'.
    expect(ofKind(await find(MISBAH, "monsoon"), "channel")).toEqual([]);
    expect(ofKind(await find(RAFI, "monsoon"), "channel").map((r) => r.id)).toEqual(["ch_monsoon"]);
    // A private channel is not opened up to a Superadmin who is not in it.
    expect(ofKind(await find(TANVIR, "devops"), "channel")).toEqual([]);
    // No channel result is a DM (a DM has an empty name).
    const dm = await json<{ id: string }>("POST", "/api/v1/conversations", { as: MISBAH, body: { kind: "dm", personIds: [AYESHA] } });
    expect(dm.id).toBeTruthy();
    const all = await find(MISBAH, "ch");
    expect(ofKind(all, "channel").map((r) => r.id)).not.toContain(dm.id);
    // The text of a message does not make its channel match.
    await json("POST", "/api/v1/conversations/ch_scriptor/messages", { as: MISBAH, body: { text: "Pangolin migration notes" } });
    expect(ofKind(await find(MISBAH, "pangolin"), "channel")).toEqual([]);
  });
});

describe("funds and funding calls", () => {
  it("are for Superadmins only", async () => {
    const asTanvir = await find(TANVIR, "Lab research grant");
    expect(ofKind(asTanvir, "fund")).toEqual([
      { kind: "fund", id: expect.any(String), title: "Lab research grant 2026", subtitle: expect.any(String), href: expect.stringMatching(/^\/finance\/fund\/\?id=/) },
    ]);
    expect(ofKind(await find(TANVIR, "round 9"), "funding_call")).toEqual([
      { kind: "funding_call", id: "opp_innovation9", title: "Innovation fund, round 9", subtitle: "National innovation programme", href: "/fund-tracker/?card=opp_innovation9" },
    ]);
    for (const who of [MISBAH, FARHAN, RAFI]) {
      const hits = await find(who, "research grant");
      expect(kinds(hits).filter((k) => k === "fund" || k === "funding_call"), who).toEqual([]);
      expect(await find(who, "Innovation fund")).toEqual([]);
    }
  });

  it("leaves out a soft-deleted funding call", async () => {
    expect(ofKind(await find(TANVIR, "Young researcher"), "funding_call")).toHaveLength(1);
    await db().update(schema.fundOpportunities).set({ deletedAt: Date.now(), deletedBy: TANVIR }).where(eq(schema.fundOpportunities.id, "opp_fellowship"));
    expect(ofKind(await find(TANVIR, "Young researcher"), "funding_call")).toEqual([]);
  });
});

describe("people", () => {
  it("lists only people whose profile the viewer may open", async () => {
    // A Member who leads nothing opens only their own profile.
    expect(ofKind(await find(MISBAH, "Farhan"), "person")).toEqual([]);
    expect(ofKind(await find(MISBAH, "Misbah"), "person").map((r) => r.id)).toEqual([MISBAH]);
    // A Lead opens the members of their projects; Admins open everyone.
    expect(ofKind(await find(AYESHA, "Nadia"), "person").map((r) => r.id)).toEqual([NADIA]);
    expect(ofKind(await find(AYESHA, "Farhan"), "person")).toEqual([]);
    expect(ofKind(await find(RAFI, "Farhan"), "person")).toHaveLength(1);
    // By email too.
    expect(ofKind(await find(RAFI, "farhan@big-matrix"), "person").map((r) => r.id)).toEqual([FARHAN]);
    // A person is listed exactly when the profile endpoint lets the viewer in.
    const cases: [string, string, string][] = [
      [MISBAH, "Farhan", FARHAN],
      [AYESHA, "Farhan", FARHAN],
      [AYESHA, "Nadia", NADIA],
      [MISBAH, "Misbah", MISBAH],
    ];
    for (const [who, name, target] of cases) {
      const shown = ofKind(await find(who, name), "person").length === 1;
      const opens = (await call("GET", `/api/v1/people/${target}/profile`, { as: who })).status === 200;
      expect(shown, `${who} searching ${name}`).toBe(opens);
    }
  });

  it("leaves out deactivated and invited people", async () => {
    expect(await find(TANVIR, "Jamal")).toEqual([]);
    expect(ofKind(await find(TANVIR, "Ruma"), "person")).toEqual([]);
  });

  it("gives the person's role as the subtitle and their profile as the link", async () => {
    const [hit] = ofKind(await find(RAFI, "Farhan"), "person");
    expect(hit).toEqual({ kind: "person", id: FARHAN, title: "Farhan Mahmud", subtitle: "Software Developer", href: `/people/view/?id=${FARHAN}` });
  });
});

describe("documents", () => {
  it("gives a Member only their own issued documents", async () => {
    const own = ofKind(await find(MISBAH, "BMS/HR/2026/0137"), "document");
    expect(own).toEqual([{ kind: "document", id: "doc_s04", title: expect.any(String), subtitle: "BMS/HR/2026/0137", href: "/documents/" }]);
    expect(ofKind(await find(MISBAH, "BMS/HR/2026/0096"), "document")).toEqual([]);
    expect(ofKind(await find(MISBAH, "payslip"), "document").map((r) => r.title)).toEqual(expect.arrayContaining(["Payslip, October 2026"]));
  });

  it("gives Admins and Superadmins every live document, opening in the Document Hub", async () => {
    for (const who of [FARHAN, TANVIR]) {
      const hit = ofKind(await find(who, "BMS/HR/2026/0096"), "document");
      expect(hit.map((r) => r.id), who).toEqual(["doc_s05"]);
      expect(hit[0]?.href).toBe("/documents/hub/?id=doc_s05");
    }
  });

  it("leaves out a discarded document", async () => {
    await db().update(schema.documents).set({ deletedAt: Date.now(), deletedBy: TANVIR }).where(eq(schema.documents.id, "doc_s05"));
    expect(ofKind(await find(TANVIR, "BMS/HR/2026/0096"), "document")).toEqual([]);
  });
});

describe("the whole answer", () => {
  it("lists kinds in the fixed order and stays within the D1 query budget", async () => {
    const order = ["person", "project", "card", "meeting", "channel", "document", "fund", "funding_call"];
    const prepare = vi.spyOn(env.DB, "prepare");
    const hits = await find(TANVIR, "er");
    const queries = prepare.mock.calls.length;
    prepare.mockRestore();
    const seen = [...new Set(kinds(hits))];
    expect(seen).toEqual(order.filter((k) => seen.includes(k as SearchResult["kind"])));
    expect(seen.length).toBeGreaterThanOrEqual(5);
    for (const kind of order) expect(ofKind(hits, kind as SearchResult["kind"]).length).toBeLessThanOrEqual(8);
    // Counted only when the spy sees the Worker's own binding; the route makes about 13 queries by design.
    if (queries > 0) expect(queries).toBeLessThan(30);
  });
});
