import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockFinance } from "./finance";
import { resetMockFundTracker } from "./fund-tracker";
import { resetMockLeave } from "./leave-mock";
import { resetMockNotifications } from "./notifications";

// Home's approvals inbox in the mock (see apps/api/test/cross-module.test.ts). Today in the mock is Wed 18 Nov 2026.

const api = createApiClient({ mode: "mock" });

beforeEach(() => {
  resetMockFinance();
  resetMockFundTracker();
  resetMockLeave();
  resetMockNotifications();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_tanvir" });
});
afterEach(() => resetMockSettings());

const call = (title: string, closesOn: string, ownerId: string) =>
  api.fundTracker.create({ title, funder: "Test funder", type: "grant", entityId: "lab", amountPoisha: 1_00_000_00, closesOn, ownerId });

describe("Home approvals inbox (mock)", () => {
  it("lists expense and leave requests oldest first, then funding calls by deadline", async () => {
    await call("Closes on the 24th", "2026-11-24", "usr_nadia");
    await call("Closes on the 20th", "2026-11-20", "usr_nadia");
    await call("Closes on the 26th", "2026-11-26", "usr_nadia");
    const { items } = (await api.dashboard.home()).approvals!;
    const kinds = items.map((i) => i.kind);
    expect(kinds.slice(0, 6).sort()).toEqual(["expense", "expense", "expense", "expense", "expense", "leave"]);
    expect(items.filter((i) => i.kind === "fund_deadline").map((i) => (i.kind === "fund_deadline" ? i.title : ""))).toEqual(["Closes on the 20th", "Closes on the 24th"]);
    const asked = items.flatMap((i) => (i.kind === "expense" || i.kind === "leave" ? [i.submittedAt] : []));
    expect([...asked].sort()).toEqual(asked);
    const leave = items.find((i) => i.kind === "leave");
    expect(leave).toMatchObject({ id: "lvr_nadia_pending", from: "2026-11-23", to: "2026-11-24", requester: { id: "usr_nadia" } });
  });

  it("drops a request once it is decided", async () => {
    await api.leave.approve("lvr_nadia_pending");
    await api.finance.approveRequest("exp_201");
    const { approvals } = await api.dashboard.home();
    expect(approvals!.items.some((i) => i.id === "lvr_nadia_pending" || i.id === "exp_201")).toBe(false);
    expect(approvals!.count).toBe(4);
  });

  it("shows a Member nothing, and a call's owner only their own closing calls", async () => {
    await call("Nadia's call", "2026-11-22", "usr_nadia");
    await call("Rafi's call", "2026-11-21", "usr_rafi");
    setMockSettings({ viewerId: "usr_misbah" });
    expect((await api.dashboard.home()).approvals).toBeNull();
    setMockSettings({ viewerId: "usr_nadia" });
    const mine = (await api.dashboard.home()).approvals!;
    expect(mine.items.map((i) => i.kind)).toEqual(["fund_deadline"]);
    expect(mine).toMatchObject({ count: 1, expenseCount: 0, totalPoisha: 0, waiting: [] });
  });

  it("caps the list at 10 and still counts everything", async () => {
    for (let i = 0; i < 8; i++) await call(`Call ${i}`, `2026-11-${19 + (i % 5)}`, "usr_nadia");
    const { approvals } = await api.dashboard.home();
    expect(approvals!.items).toHaveLength(10);
    expect(approvals!.count).toBe(5 + 1 + 8);
  });
});
