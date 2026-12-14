import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { ApiError } from "../errors";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockFinance } from "./finance";
import { resetMockFundTracker } from "./fund-tracker";

const api = createApiClient({ mode: "mock" });

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "none";
  } catch (e) {
    if (e instanceof ApiError) return e.code;
    throw e;
  }
}

beforeEach(() => {
  resetMockFinance();
  resetMockFundTracker();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_tanvir" });
});
afterEach(() => resetMockSettings());

describe("fund tracker (mock)", () => {
  it("is closed to people a Superadmin has not given it to", async () => {
    setMockSettings({ viewerId: "usr_farhan" });
    expect(await code(api.fundTracker.list())).toBe("forbidden");
  });

  it("opens to the people a Superadmin chooses, who cannot approve or change the list", async () => {
    const view = await api.fundTracker.setAccess(["usr_misbah"]);
    expect(view.people.map((p) => p.id)).toEqual(["usr_misbah"]);
    expect(await code(api.fundTracker.setAccess(["usr_monir"]))).toBe("invalid_input");
    setMockSettings({ viewerId: "usr_misbah" });
    expect((await api.people.me()).fundTrackerAccess).toBe(true);
    const [first] = await api.fundTracker.list();
    if (!first) throw new Error("the mock has no calls");
    expect(await code(api.fundTracker.approve(first.id, { totalPoisha: 1, startsOn: "2026-12-01", endsOn: "2027-11-30" }))).toBe("forbidden");
    expect(await code(api.fundTracker.access())).toBe("forbidden");
    setMockSettings({ viewerId: "usr_tanvir" });
    await api.fundTracker.setAccess([]);
    setMockSettings({ viewerId: "usr_misbah" });
    expect(await code(api.fundTracker.list())).toBe("forbidden");
  });

  it("moves cards and approving opens a fund in Finance", async () => {
    const board = await api.fundTracker.list();
    expect(board.filter((o) => o.stage === "found")).toHaveLength(3);
    const moved = await api.fundTracker.move("opp_air", { stage: "applied", index: 0 });
    expect(moved).toMatchObject({ stage: "applied", appliedOn: "2026-11-18" });
    const before = (await api.finance.funds()).length;
    const approved = await api.fundTracker.approve("opp_air", { totalPoisha: 9_50_000_00, startsOn: "2026-12-01", endsOn: "2027-11-30", code: "AQN" });
    expect(approved).toMatchObject({ stage: "approved", fund: { code: "AQN" } });
    const funds = await api.finance.funds();
    expect(funds).toHaveLength(before + 1);
    expect(funds.find((f) => f.code === "AQN")).toMatchObject({ name: "Air quality sensor network", totalPoisha: 9_50_000_00 });
    expect(await code(api.fundTracker.move("opp_air", { stage: "found" }))).toBe("conflict");
  });

  it("archives and restores", async () => {
    await api.fundTracker.archive("opp_farm");
    expect((await api.fundTracker.list()).some((o) => o.id === "opp_farm")).toBe(false);
    await api.fundTracker.restore("opp_farm");
    expect((await api.fundTracker.list()).some((o) => o.id === "opp_farm")).toBe(true);
  });
});

describe("fund tracker detail (mock)", () => {
  it("logs history and attaches, removes and restores files", async () => {
    await api.fundTracker.move("opp_farm", { stage: "applying", index: 0 });
    const added = await api.fundTracker.addFile("opp_farm", { kind: "draft", file: { name: "Draft v1.docx", sizeBytes: 2048, contentType: "application/msword" } });
    expect(added.files).toMatchObject([{ kind: "draft", name: "Draft v1.docx" }]);
    expect(added.history.map((h) => h.action).slice(0, 3)).toEqual(["file_added", "moved", "created"]);
    const fileId = added.files[0]?.id ?? "";
    expect((await api.fundTracker.removeFile("opp_farm", fileId)).files).toHaveLength(0);
    expect((await api.fundTracker.restoreFile("opp_farm", fileId)).files).toHaveLength(1);
    expect((await api.fundTracker.detail("opp_farm")).history[0]?.summary).toBe("Added draft: Draft v1.docx");
  });

  it("is for Superadmins only", async () => {
    setMockSettings({ viewerId: "usr_farhan" });
    expect(await code(api.fundTracker.detail("opp_farm"))).toBe("forbidden");
  });
});
