import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockFinance } from "./finance";
import { resetMockFundTracker } from "./fund-tracker";
import { resetMockLeave } from "./leave-mock";
import { resetMockLogBook, setMockLogBookNow } from "./logbook";
import { resetMockProjects } from "./projects";

// The project hub mock (docs/01-product/connected-plan.md, Phase 2) follows the server's rules. Dates are pinned:
// the Log Book clock is fixed to Wed 18 Nov 2026 and the leave and finance fixtures are fixed data.
//   Monsoon Sensors: Lead usr_ayesha (Member), usr_nadia, usr_tahmina, Admin usr_rafi, fund fund_lab_grant.
//   Scriptor: Admin Lead usr_farhan, Member usr_misbah. Leave: Tahmina approved 17 to 19 Nov, Nadia pending 23 to 24 Nov.

const api = createApiClient({ mode: "mock" });
const as = (viewerId: string) => setMockSettings({ viewerId });
const RANGE = { from: "2026-11-15", to: "2026-11-30" };

beforeEach(() => {
  resetMockProjects();
  resetMockFinance();
  resetMockFundTracker();
  resetMockLeave();
  resetMockLogBook();
  setMockLogBookNow("2026-11-18T04:30:00Z");
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_tanvir" });
});
afterEach(() => {
  setMockLogBookNow(null);
  resetMockSettings();
});

describe("project hub mock: Money", () => {
  it("is for Superadmins only: Admin, Lead, member and outsider are forbidden", async () => {
    for (const id of ["usr_rafi", "usr_ayesha", "usr_nadia", "usr_misbah"]) {
      as(id);
      await expect(api.projects.money("prj_monsoon"), id).rejects.toMatchObject({ code: "forbidden", status: 403 });
    }
  });

  it("gives a Superadmin the fund totals in integer poisha and the requests with status", async () => {
    const money = await api.projects.money("prj_monsoon");
    expect(money.funds.map((f) => f.id)).toEqual(["fund_lab_grant"]);
    const fund = money.funds[0]!;
    expect(fund.remainingPoisha).toBe(fund.awardPoisha - fund.spentPoisha);
    expect(fund.balancePoisha).toBe(fund.receivedPoisha - fund.spentPoisha);
    expect(money).toMatchObject({ awardPoisha: fund.awardPoisha, spentPoisha: fund.spentPoisha, remainingPoisha: fund.remainingPoisha });
    for (const n of [money.awardPoisha, money.receivedPoisha, money.spentPoisha, money.remainingPoisha, money.pendingPoisha]) expect(Number.isInteger(n)).toBe(true);
    expect(new Set(money.requests.map((r) => r.status))).toEqual(new Set(["paid", "pending", "approved"]));
    expect(money.pendingPoisha).toBe(money.requests.filter((r) => r.status === "pending").reduce((n, r) => n + r.amountPoisha, 0));
    const stamps = money.requests.map((r) => r.submittedAt);
    expect([...stamps].sort().reverse()).toEqual(stamps);
  });

  it("returns requests and empty totals for a project with no fund, and has content for each demo project", async () => {
    const scriptor = await api.projects.money("prj_scriptor");
    expect(scriptor.funds).toEqual([]);
    expect(scriptor.spentPoisha).toBe(0);
    expect(scriptor.requests.length).toBeGreaterThan(0);
    const bangla = await api.projects.money("prj_bangla_nlp");
    expect(bangla.funds.map((f) => f.id)).toEqual(["fund_lab_seed"]);
    expect(bangla.requests.length).toBeGreaterThan(0);
    await expect(api.projects.money("prj_missing")).rejects.toMatchObject({ code: "not_found" });
  });
});

describe("project hub mock: team availability", () => {
  const member = (a: Awaited<ReturnType<typeof api.projects.availability>>, id: string) => a.members.find((m) => m.person.id === id)!;

  it("refuses an outsider and a missing project", async () => {
    as("usr_misbah");
    await expect(api.projects.availability("prj_monsoon", RANGE)).rejects.toMatchObject({ code: "forbidden" });
    as("usr_tanvir");
    await expect(api.projects.availability("prj_missing", RANGE)).rejects.toMatchObject({ code: "not_found" });
  });

  it("shows a member 'On leave' only, with no type, reason or pending leave", async () => {
    as("usr_nadia");
    const body = await api.projects.availability("prj_monsoon", RANGE);
    const tahmina = member(body, "usr_tahmina");
    expect(tahmina.blocks[0]).toMatchObject({ startOn: "2026-11-17", endOn: "2026-11-19", status: "approved", redacted: true });
    expect(tahmina.blocks[0]).not.toHaveProperty("type");
    expect(tahmina.blocks[0]).not.toHaveProperty("reason");
    expect(tahmina.leaveDays).toEqual(["2026-11-17", "2026-11-18", "2026-11-19"]);
    expect(member(body, "usr_nadia").blocks).toEqual([]);
    expect(body).toMatchObject({ memberCount: body.members.length, offCount: 1 });
  });

  it("redacts for an Admin and the Lead, and shows a Superadmin type, reason and pending (not counted as off)", async () => {
    for (const id of ["usr_rafi", "usr_ayesha"]) {
      as(id);
      expect(member(await api.projects.availability("prj_monsoon", RANGE), "usr_tahmina").blocks[0], id).toMatchObject({ redacted: true });
    }
    as("usr_tanvir");
    const body = await api.projects.availability("prj_monsoon", RANGE);
    expect(member(body, "usr_tahmina").blocks[0]).toMatchObject({ redacted: false, reason: "Short trip home.", type: { code: "annual" } });
    expect(member(body, "usr_nadia").blocks[0]).toMatchObject({ status: "pending", startOn: "2026-11-23" });
    expect(member(body, "usr_nadia").leaveDays).toEqual([]);
    expect(body.offCount).toBe(1);
  });

  it("counts working days only, skips holidays and clips to the range", async () => {
    as("usr_misbah");
    const wide = await api.projects.availability("prj_scriptor", { from: "2026-12-13", to: "2026-12-20" });
    expect(member(wide, "usr_farhan").leaveDays).toEqual(["2026-12-14", "2026-12-15", "2026-12-17"]);
    const one = await api.projects.availability("prj_scriptor", { from: "2026-12-15", to: "2026-12-15" });
    expect(member(one, "usr_farhan").leaveDays).toEqual(["2026-12-15"]);
  });

  it("accepts 62 days and refuses 63, a reversed range and bad dates", async () => {
    await expect(api.projects.availability("prj_monsoon", { from: "2026-12-01", to: "2027-01-31" })).resolves.toMatchObject({ memberCount: expect.any(Number) });
    for (const range of [{ from: "2026-12-01", to: "2027-02-01" }, { from: "2026-12-05", to: "2026-12-01" }, { from: "tomorrow", to: "2026-12-01" }]) {
      await expect(api.projects.availability("prj_monsoon", range), JSON.stringify(range)).rejects.toMatchObject({ code: "invalid_input" });
    }
  });
});

describe("project hub mock: Log Book mentions", () => {
  it("is readable by members, Admins and Superadmins and refused to an outsider", async () => {
    for (const id of ["usr_misbah", "usr_farhan", "usr_rafi", "usr_tanvir"]) {
      as(id);
      await expect(api.projects.logbookMentions("prj_scriptor"), id).resolves.toMatchObject({ weeks: 4 });
    }
    as("usr_nadia");
    await expect(api.projects.logbookMentions("prj_scriptor")).rejects.toMatchObject({ code: "forbidden" });
    as("usr_tanvir");
    await expect(api.projects.logbookMentions("prj_missing")).rejects.toMatchObject({ code: "not_found" });
  });

  it("returns demo lines that name each demo project's cards, newest week first", async () => {
    for (const [project, key] of [["prj_scriptor", "SCR"], ["prj_monsoon", "MON"], ["prj_bangla_nlp", "BNC"]] as const) {
      const body = await api.projects.logbookMentions(project, { weeks: 12 });
      expect(body.weeks).toBe(12);
      expect(body.items.length, project).toBeGreaterThan(0);
      expect(body.items.every((i) => i.references.every((r) => r.startsWith(`${key}-`)) && i.line.includes(i.references[0]!)), project).toBe(true);
      const weeks = body.items.map((i) => i.weekId);
      expect([...weeks].sort().reverse()).toEqual(weeks);
    }
    const scriptor = await api.projects.logbookMentions("prj_scriptor");
    expect(scriptor.fromWeekId).toBe("2026-10-25");
    expect(scriptor.items.length).toBeGreaterThan(0);
  });

  it("looks only at the weeks asked for, and refuses 0, 13 and 2.5 weeks", async () => {
    const narrow = await api.projects.logbookMentions("prj_scriptor", { weeks: 1 });
    expect(narrow.fromWeekId).toBe("2026-11-15");
    expect(narrow.items.every((i) => i.weekId === "2026-11-15")).toBe(true);
    const wide = await api.projects.logbookMentions("prj_scriptor", { weeks: 12 });
    expect(wide.items.length).toBeGreaterThanOrEqual(narrow.items.length);
    for (const weeks of [0, 13, 2.5]) await expect(api.projects.logbookMentions("prj_scriptor", { weeks }), String(weeks)).rejects.toMatchObject({ code: "invalid_input" });
  });
});

describe("project hub mock: voice channel and origin", () => {
  it("gives the project's voice channel to everyone who can open it", async () => {
    expect((await api.projects.get("prj_monsoon")).voiceChannelId).toBe("lng_monsoon");
    as("usr_misbah");
    expect((await api.projects.get("prj_scriptor")).voiceChannelId).toBe("lng_scriptor");
    expect((await api.projects.list()).every((p) => p.voiceChannelId === `lng_${p.id.slice(4)}`)).toBe(true);
  });

  it("gives Superadmins the approved call that opened the fund, and nobody else", async () => {
    expect((await api.projects.get("prj_monsoon")).origin).toEqual({ fundCallId: "opp_monsoon", title: "Lab research grant 2026" });
    expect((await api.projects.get("prj_scriptor")).origin).toBeNull();
    expect((await api.projects.get("prj_bangla_nlp")).origin).toBeNull();
    for (const id of ["usr_rafi", "usr_ayesha", "usr_nadia"]) {
      as(id);
      expect((await api.projects.get("prj_monsoon")).origin, id).toBeNull();
    }
  });
});
