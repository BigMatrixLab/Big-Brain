import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetAuditMock } from "./audit";
import { resetMockDocuments } from "./documents";
import { resetMockFinance } from "./finance";
import { resetMockFundTracker } from "./fund-tracker";
import { resetMockLeave } from "./leave-mock";
import { resetMockLogBook } from "./logbook";
import { resetMockMeetings } from "./meetings";
import { mockRunScheduledDeactivationsNow, resetPeopleMock } from "./people";
import { resetMockProjects } from "./projects";

// The person hub and offboarding in the mock, with the same rules as apps/api/test/people-profile.test.ts and
// offboarding.test.ts. Seeded: Nadia (Monsoon and Bangla NLP), Tahmina (sole Lead of Bangla NLP),
// Ayesha (Lead of Monsoon, Overseer of Bangla NLP), Misbah (plain Member).

const api = createApiClient({ mode: "mock" });
const TANVIR = "usr_tanvir";
const RAFI = "usr_rafi";
const AYESHA = "usr_ayesha";
const KARIM = "usr_karim";
const MISBAH = "usr_misbah";
const NADIA = "usr_nadia";
const TAHMINA = "usr_tahmina";

function as(viewerId: string) {
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId });
}

beforeEach(() => {
  for (const reset of [resetPeopleMock, resetAuditMock, resetMockProjects, resetMockMeetings, resetMockLeave, resetMockFinance, resetMockFundTracker, resetMockDocuments, resetMockLogBook]) reset();
  as(TANVIR);
});

afterEach(() => resetMockSettings());

describe("profile access rule", () => {
  it("opens for Superadmins, Admins, the person and a Lead of a shared project", async () => {
    for (const viewer of [TANVIR, RAFI, NADIA, AYESHA]) {
      as(viewer);
      await expect(api.people.profile(NADIA), viewer).resolves.toMatchObject({ person: { id: NADIA } });
    }
  });

  it("is not found for a Lead of another project and a plain Member, on the profile and every tab", async () => {
    for (const viewer of [KARIM, MISBAH]) {
      as(viewer);
      for (const call of [api.people.profile, api.people.profileWork, api.people.profileMeetings, api.people.profileLogBook, api.people.profileLeave, api.people.profileMoney, api.people.profileDocuments]) {
        await expect(call(NADIA), viewer).rejects.toMatchObject({ code: "not_found" });
      }
    }
  });

  it("lists who each viewer can open", async () => {
    as(MISBAH);
    expect((await api.people.openableProfiles()).ids).toEqual([MISBAH]);
    as(AYESHA);
    expect((await api.people.openableProfiles()).ids).toEqual(expect.arrayContaining([AYESHA, NADIA, TAHMINA, RAFI]));
    expect((await api.people.openableProfiles()).ids).not.toContain(MISBAH);
    as(RAFI);
    expect((await api.people.openableProfiles()).ids).toContain(MISBAH);
  });
});

describe("tabs and their audiences", () => {
  it("gives each viewer their tabs", async () => {
    const tabs = async (viewer: string) => {
      as(viewer);
      return (await api.people.profile(NADIA)).tabs;
    };
    expect(await tabs(TANVIR)).toEqual(["work", "meetings", "logbook", "leave", "money", "documents", "account", "activity"]);
    expect(await tabs(RAFI)).toEqual(["work", "meetings", "logbook", "account", "activity"]);
    expect(await tabs(NADIA)).toEqual(["work", "meetings", "logbook", "leave", "money", "documents", "activity"]);
    expect(await tabs(AYESHA)).toEqual(["work", "activity"]);
  });

  it("answers forbidden outside the audience", async () => {
    as(AYESHA);
    await expect(api.people.profileMeetings(NADIA)).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.people.profileMoney(NADIA)).rejects.toMatchObject({ code: "forbidden" });
    as(RAFI);
    await expect(api.people.profileLeave(NADIA)).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.people.profileDocuments(NADIA)).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.people.profileMeetings(NADIA)).resolves.toBeDefined();
  });

  it("fills every tab for Nadia", async () => {
    const work = await api.people.profileWork(NADIA);
    expect(work.projects.map((p) => p.id).sort()).toEqual(["prj_bangla_nlp", "prj_monsoon"]);
    expect(work.cardsByProject.length).toBeGreaterThan(0);
    expect(work.fundCalls).not.toBeNull();
    expect((await api.people.profileMeetings(NADIA)).upcoming.length).toBeGreaterThan(0);
    const log = await api.people.profileLogBook(NADIA);
    expect(log.exempt).toBe(false);
    expect(log.weeks.length).toBeGreaterThan(0);
    expect(log.weeks.length).toBeLessThanOrEqual(10);
    const leave = await api.people.profileLeave(NADIA);
    expect([...leave.upcoming, ...leave.past].map((r) => r.id)).toContain("lvr_nadia_pending");
    const money = await api.people.profileMoney(NADIA);
    expect(money.requests.length).toBeGreaterThan(0);
    expect(JSON.stringify(money)).not.toMatch(/salary/i);
    expect((await api.people.profileDocuments(NADIA)).documents.length).toBeGreaterThan(0);
  });

  it("lists open cards overdue first, and hides fund calls from Admins", async () => {
    const work = await api.people.profileWork(NADIA);
    const group = work.cardsByProject.find((g) => g.project.id === "prj_monsoon");
    expect(group?.cards[0]?.overdue).toBe(true);
    as(RAFI);
    expect((await api.people.profileWork(TAHMINA)).fundCalls).toBeNull();
  });

  it("shows a Lead only the projects they share", async () => {
    as(AYESHA);
    const work = await api.people.profileWork(RAFI);
    expect(work.sharedOnly).toBe(true);
    expect(work.projects.map((p) => p.id)).toEqual(["prj_monsoon"]);
  });

  it("lets a person open their own money", async () => {
    as(NADIA);
    expect((await api.people.profileMoney(NADIA)).requests.length).toBeGreaterThan(0);
    expect((await api.people.profileLeave(NADIA)).balances.length).toBeGreaterThan(0);
  });
});

describe("Superadmin edit profile", () => {
  it("is for Superadmins only, validates, and writes one audit line", async () => {
    as(RAFI);
    await expect(api.people.editProfile(NADIA, { title: "Boss" })).rejects.toMatchObject({ code: "forbidden" });
    as(TANVIR);
    await expect(api.people.editProfile(NADIA, { phone: "call me" })).rejects.toMatchObject({ code: "invalid_input", details: { field: "phone" } });
    await expect(api.people.editProfile(NADIA, { name: "  " })).rejects.toMatchObject({ code: "invalid_input" });
    const edited = await api.people.editProfile(NADIA, { name: "  Nadia   Karim-Rahman ", title: "Senior Research Assistant", phone: "+880 1712 345678" });
    expect(edited).toMatchObject({ name: "Nadia Karim-Rahman", title: "Senior Research Assistant", phone: "+880 1712 345678" });
    const lines = (await api.audit.list({ action: "person.profile_edited" })).items;
    expect(lines).toHaveLength(1);
    await api.people.editProfile(NADIA, { title: "Senior Research Assistant" });
    expect((await api.audit.list({ action: "person.profile_edited" })).items).toHaveLength(1);
  });

  it("changes someone's sign-in email: checked, lowercased, refused when taken, audited", async () => {
    as(TANVIR);
    const others = await api.people.get(RAFI);
    await expect(api.people.editProfile(NADIA, { email: "nope" })).rejects.toMatchObject({ code: "invalid_input", details: { field: "email" } });
    await expect(api.people.editProfile(NADIA, { email: others.email.toUpperCase() })).rejects.toMatchObject({ code: "conflict", details: { field: "email" } });
    const edited = await api.people.editProfile(NADIA, { email: " Nadia.New@Big-Matrix.com " });
    expect(edited.email).toBe("nadia.new@big-matrix.com");
    expect((await api.audit.list({ action: "person.email_changed" })).items).toHaveLength(1);
  });
});

describe("offboarding", () => {
  it("is for Superadmins only", async () => {
    as(RAFI);
    await expect(api.people.offboarding(NADIA)).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.people.offboard(NADIA, {})).rejects.toMatchObject({ code: "forbidden" });
  });

  it("lists what a person holds", async () => {
    const ayesha = await api.people.offboarding(AYESHA);
    expect(ayesha.leadership.map((l) => [l.project.id, l.role, l.replacementRequired]).sort()).toEqual([
      ["prj_bangla_nlp", "overseer", true],
      ["prj_monsoon", "lead", true],
    ]);
    expect(ayesha.cards.length).toBeGreaterThan(0);
    expect(ayesha.meetings.length).toBeGreaterThan(0);
    const nadia = await api.people.offboarding(NADIA);
    expect(nadia.requests.map((r) => r.kind).sort()).toEqual(["expense", "leave"]);
    expect((await api.people.offboarding(TAHMINA)).fundCalls.length).toBeGreaterThan(0);
  });

  it("refuses rules breaks before changing anything", async () => {
    await expect(api.people.offboard(TANVIR, {})).rejects.toMatchObject({ code: "conflict" });
    await expect(api.people.offboard(KARIM, { deactivateOn: "2020-01-01" })).rejects.toMatchObject({ code: "invalid_input", details: { field: "deactivateOn" } });
    await expect(api.people.offboard(TAHMINA, { cards: [{ cardId: "crd_bnc18", assignTo: NADIA }], leads: [{ projectId: "prj_bangla_nlp", role: "lead", replaceWith: null }] })).rejects.toMatchObject({ code: "conflict" });
    await expect(api.people.offboard(TAHMINA, { cards: [{ cardId: "crd_bnc18", assignTo: MISBAH }] })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(api.people.offboard(AYESHA, { leads: [{ projectId: "prj_bangla_nlp", role: "overseer", replaceWith: null }] })).rejects.toMatchObject({ code: "conflict" });
    expect((await api.people.account(TAHMINA)).status).toBe("active");
    expect((await api.people.offboarding(TAHMINA)).cards.map((c) => c.id)).toContain("crd_bnc18");
  });

  it("hands over cards, the sole Lead and a funding call, leaves the rest, and deactivates", async () => {
    const before = await api.people.offboarding(TAHMINA);
    const result = await api.people.offboard(TAHMINA, {
      cards: [{ cardId: "crd_bnc18", assignTo: null }],
      leads: [{ projectId: "prj_bangla_nlp", role: "lead", replaceWith: NADIA }],
      fundCalls: [{ id: "opp_asr", ownerId: RAFI }],
    });
    expect(result).toMatchObject({ deactivatedNow: true, scheduledFor: null });
    expect(result.person.status).toBe("deactivated");
    expect(result.handedOver).toEqual(expect.arrayContaining(["BNC-18 unassigned", expect.stringContaining("takes over as Lead")]));
    expect(result.skipped).toEqual(["1 open card left as they are"]);
    // BNC-15 sits in the Review lane, which counts as finished, so only MON-8 and BNC-18 are open.
    expect(before.cards.length).toBe(2);
    const nadia = await api.people.profileWork(NADIA);
    expect(nadia.projects.find((p) => p.id === "prj_bangla_nlp")?.role).toBe("lead");
    const audit = (await api.audit.list({ action: "person.offboarded" })).items;
    expect(audit).toHaveLength(1);
    await expect(api.people.offboard(TAHMINA, {})).rejects.toMatchObject({ code: "conflict" });
  });

  it("can skip everything", async () => {
    const result = await api.people.offboard(KARIM, {});
    expect(result.handedOver).toEqual([]);
    expect(result.person.status).toBe("deactivated");
  });

  it("decides pending requests and hands over a meeting", async () => {
    const holds = await api.people.offboarding(NADIA);
    const expense = holds.requests.find((r) => r.kind === "expense");
    const leaveRequest = holds.requests.find((r) => r.kind === "leave");
    const result = await api.people.offboard(NADIA, {
      requests: [
        { kind: "expense", id: expense?.id ?? "", action: "reject", note: "Receipt missing" },
        { kind: "leave", id: leaveRequest?.id ?? "", action: "approve" },
      ],
    });
    expect(result.handedOver.length).toBe(2);
    const money = await api.people.profileMoney(NADIA);
    expect(money.requests.find((r) => r.id === expense?.id)?.status).toBe("rejected");
    const meeting = (await api.people.offboarding(AYESHA)).meetings[0];
    const second = await api.people.offboard(AYESHA, { meetings: [{ meetingId: meeting?.id ?? "", action: "handover", to: TAHMINA }], leads: [{ projectId: "prj_monsoon", role: "lead", replaceWith: TAHMINA }, { projectId: "prj_bangla_nlp", role: "overseer", replaceWith: RAFI }] });
    expect(second.handedOver).toEqual(expect.arrayContaining([expect.stringContaining("organises it now")]));
  });
});

describe("scheduled deactivation", () => {
  const day = (offset: number) => new Date(Date.parse("2026-11-18T04:30:00Z") + offset * 86_400_000).toISOString().slice(0, 10);

  it("schedules, cancels, schedules again and runs on the day at 18:00 Dhaka", async () => {
    const scheduled = await api.people.offboard(RAFI, { deactivateOn: day(1) });
    expect(scheduled).toMatchObject({ deactivatedNow: false, scheduledFor: day(1) });
    expect(scheduled.person).toMatchObject({ status: "active", deactivateOn: day(1) });
    expect((await api.people.profile(RAFI)).scheduledDeactivation?.on).toBe(day(1));
    const cleared = await api.people.cancelScheduledDeactivation(RAFI);
    expect(cleared.deactivateOn).toBeUndefined();
    await api.people.offboard(RAFI, { deactivateOn: day(1) });
    // Before the day, and on the day before 18:00 Dhaka (12:00 UTC), nothing happens.
    expect(mockRunScheduledDeactivationsNow(new Date(`${day(1)}T11:00:00Z`))).toBe(0);
    expect((await api.people.account(RAFI)).status).toBe("active");
    expect(mockRunScheduledDeactivationsNow(new Date(`${day(1)}T12:00:00Z`))).toBe(1);
    expect(await api.people.account(RAFI)).toMatchObject({ status: "deactivated" });
    expect((await api.audit.list({ action: "person.deactivated" })).items.some((a) => a.target.id === RAFI)).toBe(true);
  });
});
