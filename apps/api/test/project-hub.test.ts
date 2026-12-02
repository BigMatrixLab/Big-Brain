import { schema } from "@big-brain/db";
import type { Project, ProjectAvailability, ProjectLogbookMentions, ProjectMoney } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { clock } from "../src/modules/finance/rules";
import { linesWithReferences } from "../src/modules/logbook/service";
import { seeds } from "../src/seed/index";
import { call, db, json, seedModule } from "./helpers";

// The project hub (docs/01-product/connected-plan.md, Phase 2): Money (Superadmin only), team availability,
// Log Book mentions, and the voice channel and origin on a project. The clock is pinned to the demo's "now"
// (Wed 18 Nov 2026); every date below is fixed, none is relative to today.
//   Monsoon Sensors: Lead usr_ayesha (Member), usr_nadia, usr_tahmina, Admin usr_rafi. Its fund is fund_lab_grant,
//   opened by the approved call opp_monsoon. Scriptor: Admin Lead usr_farhan, Member usr_misbah; no fund.
// Seeded leave: Tahmina approved 17 to 19 Nov, Nadia pending 23 to 24 Nov, Farhan approved 14 to 17 Dec (16 Dec is a holiday).

const TANVIR = "usr_tanvir";
const RAFI = "usr_rafi";
const AYESHA = "usr_ayesha";
const NADIA = "usr_nadia";
const MISBAH = "usr_misbah";
const NOW = Date.parse("2026-11-18T04:30:00Z");

const money = (as: string, id = "prj_monsoon") => call("GET", `/api/v1/projects/${id}/money`, { as });
const availability = (as: string, id: string, range: string) => call("GET", `/api/v1/projects/${id}/availability?${range}`, { as });
const mentions = (as: string, id: string, query = "") => call("GET", `/api/v1/projects/${id}/logbook-mentions${query}`, { as });
const audits = (action: string) => db().select().from(schema.auditLog).where(eq(schema.auditLog.action, action as never)).all();

beforeAll(async () => {
  clock.now = () => NOW;
  for (const [, seed] of seeds) await seedModule(seed);
});

describe("project hub: Money", () => {
  it("needs a session", async () => {
    expect((await call("GET", "/api/v1/projects/prj_monsoon/money")).status).toBe(401);
  });

  it("is for Superadmins only: an Admin, the project Lead, a member and an outsider get 403", async () => {
    for (const as of [RAFI, AYESHA, NADIA, MISBAH]) expect((await money(as)).status, as).toBe(403);
    expect((await money(MISBAH, "prj_missing")).status).toBe(403);
  });

  it("gives a Superadmin the linked fund with award, received, spent and remaining in integer poisha", async () => {
    const body = await json<ProjectMoney>("GET", "/api/v1/projects/prj_monsoon/money", { as: TANVIR });
    expect(body.funds.map((f) => f.id)).toEqual(["fund_lab_grant"]);
    const fund = body.funds[0]!;
    expect(fund).toMatchObject({ code: "LAB", type: "grant", entityId: "lab", status: "active" });
    for (const n of [fund.awardPoisha, fund.receivedPoisha, fund.spentPoisha, fund.remainingPoisha, fund.balancePoisha]) expect(Number.isInteger(n)).toBe(true);
    expect(fund.awardPoisha).toBeGreaterThan(0);
    expect(fund.spentPoisha).toBeGreaterThan(0);
    expect(fund.remainingPoisha).toBe(fund.awardPoisha - fund.spentPoisha);
    expect(fund.balancePoisha).toBe(fund.receivedPoisha - fund.spentPoisha);
    expect(body).toMatchObject({ awardPoisha: fund.awardPoisha, spentPoisha: fund.spentPoisha, remainingPoisha: fund.remainingPoisha, receivedPoisha: fund.receivedPoisha });
    // The same numbers the fund's own page shows.
    const funds = await json<{ id: string; spentPoisha: number; receivedPoisha: number; totalPoisha: number }[]>("GET", "/api/v1/funds", { as: TANVIR });
    expect(funds.find((f) => f.id === "fund_lab_grant")).toMatchObject({ spentPoisha: fund.spentPoisha, receivedPoisha: fund.receivedPoisha, totalPoisha: fund.awardPoisha });
  });

  it("lists the project's expense requests with status, newest first, and sums what is waiting", async () => {
    const body = await json<ProjectMoney>("GET", "/api/v1/projects/prj_monsoon/money", { as: "usr_monir" });
    expect(body.requests.length).toBeGreaterThanOrEqual(5);
    expect(new Set(body.requests.map((r) => r.status))).toEqual(new Set(["paid", "pending", "approved"]));
    expect(body.requests.map((r) => r.purpose)).toEqual(expect.arrayContaining(["Sample bottles and labels", "Lab reagents"]));
    const stamps = body.requests.map((r) => r.submittedAt);
    expect([...stamps].sort().reverse()).toEqual(stamps);
    const waiting = (status: string) => body.requests.filter((r) => r.status === status).reduce((n, r) => n + r.amountPoisha, 0);
    expect(body.pendingPoisha).toBe(waiting("pending"));
    expect(body.pendingPoisha).toBeGreaterThan(0);
    expect(body.approvedUnpaidPoisha).toBe(waiting("approved"));
    expect(body.requests.every((r) => r.requester.id && Number.isInteger(r.amountPoisha))).toBe(true);
  });

  it("returns requests and no fund for a project with none (Scriptor), and 404 for a missing project", async () => {
    const body = await json<ProjectMoney>("GET", "/api/v1/projects/prj_scriptor/money", { as: TANVIR });
    expect(body.funds).toEqual([]);
    expect([body.awardPoisha, body.receivedPoisha, body.spentPoisha, body.remainingPoisha, body.balancePoisha]).toEqual([0, 0, 0, 0, 0]);
    expect(body.requests.length).toBeGreaterThan(0);
    expect((await money(TANVIR, "prj_missing")).status).toBe(404);
  });

  it("audits each view of a project's money", async () => {
    const before = (await audits("finance.record_viewed")).length;
    await money(TANVIR);
    const rows = await audits("finance.record_viewed");
    expect(rows.length).toBe(before + 1);
    expect(rows.some((r) => r.targetId === "project:prj_monsoon" && r.targetLabel === "Monsoon Sensors")).toBe(true);
  });
});

describe("project hub: team availability", () => {
  const RANGE = "from=2026-11-15&to=2026-11-30";
  const member = (a: ProjectAvailability, id: string) => a.members.find((m) => m.person.id === id)!;

  it("needs a session and a project you can open: an outsider gets 403, a missing project 404", async () => {
    expect((await call("GET", `/api/v1/projects/prj_monsoon/availability?${RANGE}`)).status).toBe(401);
    expect((await availability(MISBAH, "prj_monsoon", RANGE)).status).toBe(403);
    expect((await availability(TANVIR, "prj_missing", RANGE)).status).toBe(404);
  });

  it("shows a member 'On leave' only: no type, no reason, and no pending leave", async () => {
    const body = await json<ProjectAvailability>("GET", `/api/v1/projects/prj_monsoon/availability?${RANGE}`, { as: NADIA });
    expect(body).toMatchObject({ from: "2026-11-15", to: "2026-11-30" });
    const tahmina = member(body, "usr_tahmina");
    expect(tahmina.blocks).toHaveLength(1);
    expect(tahmina.blocks[0]).toMatchObject({ startOn: "2026-11-17", endOn: "2026-11-19", part: "full", status: "approved", redacted: true });
    expect(tahmina.blocks[0]).not.toHaveProperty("type");
    expect(tahmina.blocks[0]).not.toHaveProperty("reason");
    expect(JSON.stringify(body)).not.toContain("Short trip home");
    expect(tahmina.leaveDays).toEqual(["2026-11-17", "2026-11-18", "2026-11-19"]);
    // Nadia's own pending request is hidden from her, as on the leave calendar.
    expect(member(body, NADIA).blocks).toEqual([]);
    expect(body.memberCount).toBe(body.members.length);
    expect(body.offCount).toBe(1);
  });

  it("redacts the same way for the project Lead and an Admin", async () => {
    for (const as of [AYESHA, RAFI]) {
      const body = await json<ProjectAvailability>("GET", `/api/v1/projects/prj_monsoon/availability?${RANGE}`, { as });
      expect(member(body, "usr_tahmina").blocks[0], as).toMatchObject({ redacted: true });
      expect(member(body, "usr_tahmina").blocks[0], as).not.toHaveProperty("reason");
      expect(member(body, NADIA).blocks, as).toEqual([]);
    }
  });

  it("gives a Superadmin the type, the reason and pending requests, but pending days do not count as off", async () => {
    const body = await json<ProjectAvailability>("GET", `/api/v1/projects/prj_monsoon/availability?${RANGE}`, { as: TANVIR });
    expect(member(body, "usr_tahmina").blocks[0]).toMatchObject({ redacted: false, type: { code: "annual" }, reason: "Short trip home." });
    const nadia = member(body, NADIA);
    expect(nadia.blocks).toHaveLength(1);
    expect(nadia.blocks[0]).toMatchObject({ status: "pending", startOn: "2026-11-23", endOn: "2026-11-24", redacted: false });
    expect(nadia.leaveDays).toEqual([]);
    expect(body.offCount).toBe(1);
  });

  it("lets the person see their own type and reason", async () => {
    const body = await json<ProjectAvailability>("GET", `/api/v1/projects/prj_monsoon/availability?${RANGE}`, { as: "usr_tahmina" });
    expect(member(body, "usr_tahmina").blocks[0]).toMatchObject({ redacted: false, reason: "Short trip home." });
  });

  it("counts working days only, leaves out holidays and clips to the range", async () => {
    // Mon 14 to Thu 17 Dec: Wed 16 Dec is Victory Day.
    const wide = await json<ProjectAvailability>("GET", "/api/v1/projects/prj_scriptor/availability?from=2026-12-13&to=2026-12-20", { as: MISBAH });
    expect(member(wide, "usr_farhan").leaveDays).toEqual(["2026-12-14", "2026-12-15", "2026-12-17"]);
    expect(member(wide, "usr_farhan").blocks[0]).toMatchObject({ redacted: true });
    const clipped = await json<ProjectAvailability>("GET", "/api/v1/projects/prj_scriptor/availability?from=2026-12-15&to=2026-12-15", { as: MISBAH });
    expect(member(clipped, "usr_farhan").leaveDays).toEqual(["2026-12-15"]);
    const none = await json<ProjectAvailability>("GET", "/api/v1/projects/prj_scriptor/availability?from=2026-12-01&to=2026-12-10", { as: MISBAH });
    expect(none.offCount).toBe(0);
    expect(none.members.every((m) => m.blocks.length === 0 && m.leaveDays.length === 0)).toBe(true);
  });

  it("accepts 62 days and refuses 63, a reversed range and missing dates", async () => {
    expect((await availability(NADIA, "prj_monsoon", "from=2026-12-01&to=2027-01-31")).status).toBe(200);
    expect((await availability(NADIA, "prj_monsoon", "from=2026-12-01&to=2027-02-01")).status).toBe(400);
    expect((await availability(NADIA, "prj_monsoon", "from=2026-12-05&to=2026-12-01")).status).toBe(400);
    expect((await availability(NADIA, "prj_monsoon", "from=2026-12-01")).status).toBe(400);
    expect((await availability(NADIA, "prj_monsoon", "from=tomorrow&to=2026-12-01")).status).toBe(400);
  });
});

describe("project hub: Log Book mentions", () => {
  const entry = (id: string, userId: string, weekStartOn: string, texts: string[], submittedAt: number | null) =>
    db().insert(schema.logbookEntries).values({
      id,
      userId,
      weekStartOn,
      bullets: texts.map((text, i) => ({ id: `t_hub_${id}_${i}`, text })),
      status: submittedAt === null ? "draft" : "submitted",
      submittedAt,
      editCount: 0,
      isLate: false,
      savedAt: Date.parse(weekStartOn),
      createdAt: Date.parse(weekStartOn),
      updatedAt: Date.parse(weekStartOn),
    });
  const mine = (body: ProjectLogbookMentions) => body.items.filter((i) => i.lineId.startsWith("t_hub_"));

  beforeAll(async () => {
    // Misbah never logged week 25 Oct, so this is the only entry in that slot. Nadia's 8 Nov is a draft.
    await entry("lbe_hub_a", MISBAH, "2026-10-25", ["Shipped SCR-42 and scr-43 to the pilot", "Cleaned up XSCR-5 and SCR-9a (not cards)", "Checked MON-9 readings"], Date.parse("2026-10-30T05:00:00Z"));
    await entry("lbe_hub_b", NADIA, "2026-11-08", ["Draft line about SCR-9"], null);
  });

  it("needs a session; an outsider gets 403 and a missing project 404", async () => {
    expect((await call("GET", "/api/v1/projects/prj_scriptor/logbook-mentions")).status).toBe(401);
    expect((await mentions(NADIA, "prj_scriptor")).status).toBe(403);
    expect((await mentions(TANVIR, "prj_missing")).status).toBe(404);
  });

  it("is readable by project members, the Lead, Admins and Superadmins", async () => {
    for (const as of [MISBAH, "usr_farhan", RAFI, TANVIR, "usr_monir"]) expect((await mentions(as, "prj_scriptor")).status, as).toBe(200);
  });

  it("returns submitted lines that name this project's cards, with author, week and references", async () => {
    const body = await json<ProjectLogbookMentions>("GET", "/api/v1/projects/prj_scriptor/logbook-mentions", { as: MISBAH });
    expect(body).toMatchObject({ weeks: 4, fromWeekId: "2026-10-25" });
    const lines = mine(body);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      person: { id: MISBAH },
      weekId: "2026-10-25",
      line: "Shipped SCR-42 and scr-43 to the pilot",
      references: ["SCR-42", "SCR-43"],
    });
    expect(lines[0]?.submittedAt).toBe("2026-10-30T05:00:00.000Z");
    // The demo data's own lines name Scriptor cards too, and every hit names a Scriptor card.
    expect(body.items.length).toBeGreaterThan(1);
    expect(body.items.every((i) => i.references.length > 0 && i.references.every((r) => /^SCR-\d+$/.test(r)))).toBe(true);
    const weeks = body.items.map((i) => i.weekId);
    expect([...weeks].sort().reverse()).toEqual(weeks);
  });

  it("leaves out drafts, other projects' references and weeks outside the range", async () => {
    const scriptor = await json<ProjectLogbookMentions>("GET", "/api/v1/projects/prj_scriptor/logbook-mentions", { as: TANVIR });
    expect(scriptor.items.some((i) => i.line.startsWith("Draft line"))).toBe(false);
    const monsoon = await json<ProjectLogbookMentions>("GET", "/api/v1/projects/prj_monsoon/logbook-mentions", { as: TANVIR });
    expect(mine(monsoon).map((i) => i.references)).toEqual([["MON-9"]]);
    const three = await json<ProjectLogbookMentions>("GET", "/api/v1/projects/prj_scriptor/logbook-mentions?weeks=3", { as: TANVIR });
    expect(three.fromWeekId).toBe("2026-11-01");
    expect(mine(three)).toEqual([]);
    const twelve = await json<ProjectLogbookMentions>("GET", "/api/v1/projects/prj_scriptor/logbook-mentions?weeks=12", { as: TANVIR });
    expect(twelve.fromWeekId).toBe("2026-08-30");
    expect(twelve.items.length).toBeGreaterThanOrEqual(scriptor.items.length);
  });

  it("accepts 1 to 12 weeks and refuses 0, 13 and text", async () => {
    for (const weeks of ["1", "12"]) expect((await mentions(MISBAH, "prj_scriptor", `?weeks=${weeks}`)).status).toBe(200);
    for (const weeks of ["0", "13", "many", "2.5"]) expect((await mentions(MISBAH, "prj_scriptor", `?weeks=${weeks}`)).status, weeks).toBe(400);
  });

  it("finds lines through the service with a pinned clock and keeps drafts private", async () => {
    const { fromWeekId, hits } = await linesWithReferences(db(), "SCR", 4, NOW);
    expect(fromWeekId).toBe("2026-10-25");
    expect(hits.some((h) => h.lineId === "t_hub_lbe_hub_a_0")).toBe(true);
    expect(hits.some((h) => h.userId === NADIA && h.weekId === "2026-11-08" && h.text.startsWith("Draft"))).toBe(false);
    const row = await db().select().from(schema.logbookEntries).where(and(eq(schema.logbookEntries.id, "lbe_hub_b"))).get();
    expect(row?.submittedAt).toBeNull();
  });
});

describe("project hub: voice channel and origin on a project", () => {
  const get = (as: string, id: string) => json<Project>("GET", `/api/v1/projects/${id}`, { as });

  it("gives every member the project's voice channel", async () => {
    for (const as of [TANVIR, RAFI, AYESHA, NADIA]) expect((await get(as, "prj_monsoon")).voiceChannelId, as).toBe("lng_monsoon");
    expect((await get(MISBAH, "prj_scriptor")).voiceChannelId).toBe("lng_scriptor");
  });

  it("gives a Superadmin the approved funding call that opened the project's fund", async () => {
    expect((await get(TANVIR, "prj_monsoon")).origin).toEqual({ fundCallId: "opp_monsoon", title: "Lab research grant 2026" });
    expect((await get("usr_monir", "prj_monsoon")).origin).toEqual({ fundCallId: "opp_monsoon", title: "Lab research grant 2026" });
  });

  it("is null when the project has no approved call, and for everyone but Superadmins", async () => {
    expect((await get(TANVIR, "prj_scriptor")).origin).toBeNull();
    // Bangla NLP has a fund but its call is still being applied for.
    expect((await get(TANVIR, "prj_bangla_nlp")).origin).toBeNull();
    for (const as of [RAFI, AYESHA, NADIA]) expect((await get(as, "prj_monsoon")).origin, as).toBeNull();
  });

  it("is on the project list too, and null when the channel is turned off or the project has none", async () => {
    const list = await json<{ items: Project[] }>("GET", "/api/v1/projects", { as: TANVIR });
    const monsoon = list.items.find((p) => p.id === "prj_monsoon");
    expect(monsoon).toMatchObject({ voiceChannelId: "lng_monsoon", origin: { fundCallId: "opp_monsoon" } });
    const created = await json<Project>("POST", "/api/v1/projects", { as: TANVIR, status: 201, body: { name: "Hub test project", entityIds: ["solutions"], leadId: "usr_farhan", memberIds: [MISBAH] } });
    expect(created).toMatchObject({ voiceChannelId: null, origin: null });
    await db().update(schema.voiceRooms).set({ enabled: false }).where(eq(schema.voiceRooms.id, "lng_monsoon"));
    expect((await get(NADIA, "prj_monsoon")).voiceChannelId).toBeNull();
    await db().update(schema.voiceRooms).set({ enabled: true }).where(eq(schema.voiceRooms.id, "lng_monsoon"));
    expect((await get(NADIA, "prj_monsoon")).voiceChannelId).toBe("lng_monsoon");
  });
});
