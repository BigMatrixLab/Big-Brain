import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { ApiError } from "../errors";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { daysUntil, projectStatus } from "./dashboard";
import { resetMockNotifications } from "./notifications";

const api = createApiClient({ mode: "mock" });

beforeEach(() => {
  resetMockNotifications();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => resetMockSettings());

async function errorCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error.code;
    throw error;
  }
  return "none";
}

describe("helpers", () => {
  it("counts whole Dhaka days to a due date", () => {
    // Fixture now: Wed 18 Nov 2026, 10:30 Dhaka.
    expect(daysUntil("2026-11-18T17:59:00Z")).toBe(0); // Wed 23:59 Dhaka
    expect(daysUntil("2026-11-18T18:00:00Z")).toBe(1); // Thu 00:00 Dhaka
    expect(daysUntil("2026-11-15T12:00:00Z")).toBe(-3);
  });

  it("reads project health from overdue cards", () => {
    expect(projectStatus(0)).toBe("on_track");
    expect(projectStatus(1)).toBe("at_risk");
    expect(projectStatus(3)).toBe("behind");
  });
});

describe("dashboard.home (mock)", () => {
  it("lists my open cards due within 7 days or overdue, soonest first", async () => {
    const home = await api.dashboard.home();
    const refs = home.myCards.map((c) => c.ref);
    expect(refs).toEqual(["SCR-35", "SCR-42", "SCR-44", "LDG-19"]);
    expect(home.myCards.every((c) => c.assignees.some((a) => a.id === "usr_misbah"))).toBe(true);
    expect(refs).not.toContain("SCR-31"); // done
  });

  it("shows this week's draft log and the missing weeks", async () => {
    const { logBook } = await api.dashboard.home();
    expect(logBook?.week.weekId).toBe("2026-11-15");
    expect(logBook?.state).toBe("draft");
    expect(logBook?.loggedDays).toEqual(["2026-11-15", "2026-11-16", "2026-11-17"]);
    expect(logBook?.missingWeeks.map((w) => w.weekId)).toEqual(["2026-10-25", "2026-11-08"]);
  });

  it("gives the CEO no Log Book", async () => {
    setMockSettings({ viewerId: "usr_monir" });
    const home = await api.dashboard.home();
    expect(home.logBook).toBeNull();
  });

  it("splits my meetings into today and the next days", async () => {
    const home = await api.dashboard.home();
    expect(home.meetingsToday.map((m) => m.id)).toEqual(["mtg_standup", "mtg_sync"]);
    expect(home.meetingsUpcoming.map((m) => m.id)).toEqual(["mtg_one_on_one", "mtg_ledger_demo", "mtg_town_hall_nov"]);
  });

  it("matches the bell's unread count", async () => {
    const home = await api.dashboard.home();
    expect(home.unreadNotifications).toBe(await api.notifications.unreadCount());
    await api.notifications.markAllRead();
    expect((await api.dashboard.home()).unreadNotifications).toBe(0);
  });

  it("shows approvals to Superadmins only", async () => {
    expect((await api.dashboard.home()).approvals).toBeNull();
    setMockSettings({ viewerId: "usr_farhan" });
    expect((await api.dashboard.home()).approvals).toBeNull();
    setMockSettings({ viewerId: "usr_tanvir" });
    const approvals = (await api.dashboard.home()).approvals;
    expect(approvals?.count).toBe(4);
    expect(approvals?.totalPoisha).toBe(2_605_000);
    expect(approvals?.waiting).toHaveLength(3);
    expect(approvals?.waiting[0]?.reference).toBe("EXP-0199");
  });

  it("returns empty lists in the empty scenario and fails in the error scenario", async () => {
    setMockSettings({ scenario: "empty" });
    const home = await api.dashboard.home();
    expect(home.myCards).toEqual([]);
    expect(home.meetingsToday).toEqual([]);
    expect(home.logBook?.state).toBe("not_started");
    setMockSettings({ scenario: "error" });
    expect(await errorCode(api.dashboard.home())).toBe("server_error");
  });
});

describe("dashboard.entity (mock)", () => {
  it("is closed to Members, in every scenario", async () => {
    expect(await errorCode(api.dashboard.entity())).toBe("forbidden");
    setMockSettings({ scenario: "empty" });
    expect(await errorCode(api.dashboard.entity())).toBe("forbidden");
  });

  it("leaves finance, approvals and documents out for Admins", async () => {
    setMockSettings({ viewerId: "usr_farhan" });
    const dashboard = await api.dashboard.entity();
    expect(dashboard.finance).toBeNull();
    expect(dashboard.approvals).toBeNull();
    expect(dashboard.recentDocuments).toBeNull();
    expect(dashboard.projects.length).toBeGreaterThan(0);
  });

  it("adds finance, approvals and documents for Superadmins", async () => {
    setMockSettings({ viewerId: "usr_tanvir" });
    const dashboard = await api.dashboard.entity();
    expect(dashboard.finance?.funds).toHaveLength(4);
    for (const fund of dashboard.finance?.funds ?? []) {
      expect(Number.isInteger(fund.spentPoisha)).toBe(true);
      expect(fund.spentPoisha).toBe(fund.heads.reduce((sum, h) => sum + h.spentPoisha, 0));
    }
    expect(dashboard.approvals).toHaveLength(4);
    expect(dashboard.recentDocuments?.length).toBeGreaterThan(0);
  });

  it("filters everything by entity", async () => {
    setMockSettings({ viewerId: "usr_tanvir" });
    const lab = await api.dashboard.entity({ entity: "lab" });
    expect(lab.entity).toBe("lab");
    expect(lab.projects.map((p) => p.name)).toEqual(["Bangla NLP Corpus", "Monsoon Sensors"]);
    expect(lab.overdueCards.every((c) => c.project.entityId === "lab")).toBe(true);
    expect(lab.team.every((t) => t.entityIds.includes("lab"))).toBe(true);
    expect(lab.meetings.every((m) => m.entityIds.includes("lab"))).toBe(true);
    expect(lab.finance?.funds.every((f) => f.entityId === "lab")).toBe(true);
    expect(lab.approvals?.every((r) => r.entityId === "lab")).toBe(true);
  });

  it("keeps the stat cards in line with the lists", async () => {
    setMockSettings({ viewerId: "usr_farhan" });
    const d = await api.dashboard.entity();
    expect(d.stats.activeProjects).toBe(d.projects.length);
    expect(d.stats.overdueCards).toBe(d.overdueCards.length);
    expect(d.stats.meetingsThisWeek).toBe(d.meetings.length);
    expect(d.stats.teamCount).toBe(d.team.filter((t) => t.status === "active").length);
    const week = d.stats.logBook;
    expect(week.expected).toBe(d.logBook.people.length);
    expect(week.submitted + week.late + week.missing + week.open).toBe(week.expected);
    expect(d.stats.logBookLastWeek.missing).toBeGreaterThan(0);
  });

  it("never lists the CEO in the Log Book grid, and shows the last six weeks", async () => {
    setMockSettings({ viewerId: "usr_tanvir" });
    const d = await api.dashboard.entity();
    expect(d.logBook.people.some((row) => row.person.id === "usr_monir")).toBe(false);
    expect(d.logBook.weeks.map((w) => w.weekId)).toEqual([
      "2026-10-11",
      "2026-10-18",
      "2026-10-25",
      "2026-11-01",
      "2026-11-08",
      "2026-11-15",
    ]);
    const misbah = d.logBook.people.find((row) => row.person.id === "usr_misbah");
    expect(misbah?.weeks["2026-10-25"]).toBe("missing");
    expect(misbah?.weeks["2026-11-15"]).toBe("open");
  });

  it("rejects an unknown entity", async () => {
    setMockSettings({ viewerId: "usr_farhan" });
    expect(await errorCode(api.dashboard.entity({ entity: "mars" as never }))).toBe("invalid_input");
  });

  it("returns empty lists in the empty scenario", async () => {
    setMockSettings({ viewerId: "usr_tanvir", scenario: "empty" });
    const d = await api.dashboard.entity();
    expect(d.projects).toEqual([]);
    expect(d.finance?.funds).toEqual([]);
    expect(d.approvals).toEqual([]);
  });
});
