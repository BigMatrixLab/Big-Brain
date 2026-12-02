import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { ApiError } from "../errors";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockLeave } from "./leave-mock";

// api.leave.availability in the mock (see apps/api/test/cross-module.test.ts). Today in the mock is Wed 18 Nov 2026.
// Seeded leave: Tahmina approved 17 to 19 Nov, Nadia pending 23 to 24 Nov, Farhan approved 14 to 17 Dec (16 Dec is a holiday).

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
  resetMockLeave();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => resetMockSettings());

const range = { from: "2026-11-15", to: "2026-11-26" };

describe("leave availability (mock)", () => {
  it("gives every level the same names and days, and nothing else", async () => {
    for (const viewerId of ["usr_misbah", "usr_rafi", "usr_tanvir"]) {
      setMockSettings({ viewerId });
      const body = await api.leave.availability({ userIds: ["usr_tahmina", "usr_nadia", "usr_misbah"], ...range });
      expect(body).toEqual({ ...range, onLeave: [{ userId: "usr_tahmina", name: "Tahmina Akter", days: ["2026-11-17", "2026-11-18", "2026-11-19"] }], inactive: [] });
    }
  });

  it("skips holidays and pending leave", async () => {
    const holiday = await api.leave.availability({ userIds: ["usr_farhan"], from: "2026-12-13", to: "2026-12-18" });
    expect(holiday.onLeave[0]?.days).toEqual(["2026-12-14", "2026-12-15", "2026-12-17"]);
    expect((await api.leave.availability({ userIds: ["usr_nadia"], from: "2026-11-22", to: "2026-11-26" })).onLeave).toEqual([]);
  });

  it("lists deactivated people apart and ignores unknown ids", async () => {
    const body = await api.leave.availability({ userIds: ["usr_jamal", "usr_nobody", "usr_tahmina"], ...range });
    expect(body.inactive).toEqual(["usr_jamal"]);
    expect(body.onLeave.map((p) => p.userId)).toEqual(["usr_tahmina"]);
  });

  it("refuses more than 50 people, more than 62 days, a backwards range and no people", async () => {
    const many = Array.from({ length: 51 }, (_, i) => `usr_x${i}`);
    expect(await code(api.leave.availability({ userIds: many, from: "2026-11-01", to: "2026-11-02" }))).toBe("invalid_input");
    expect(await code(api.leave.availability({ userIds: many.slice(0, 50), from: "2026-11-01", to: "2026-12-31" }))).toBe("none");
    expect(await code(api.leave.availability({ userIds: ["usr_tahmina"], from: "2026-11-01", to: "2027-01-02" }))).toBe("invalid_input");
    expect(await code(api.leave.availability({ userIds: ["usr_tahmina"], from: "2026-11-10", to: "2026-11-09" }))).toBe("invalid_input");
    expect(await code(api.leave.availability({ userIds: [], ...range }))).toBe("invalid_input");
  });
});
