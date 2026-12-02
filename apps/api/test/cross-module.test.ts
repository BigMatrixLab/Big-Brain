import { addDayKeys, dhakaDayKey } from "@big-brain/shared";
import type { FundOpportunity, HomeSummary, LeaveAvailability, LeaveRequest } from "@big-brain/types";
import { beforeAll, describe, expect, it } from "vitest";
import { seeds } from "../src/seed/index";
import { call, json, seedModule } from "./helpers";

// Phase 3A of docs/01-product/connected-plan.md: leave warnings (GET /v1/leave/availability) and Home's one
// approvals inbox (GET /v1/me/home `approvals.items`).
// Seeded leave: Tahmina approved 17 to 19 Nov, Nadia pending 23 to 24 Nov, Farhan approved 14 to 17 Dec
// (Wed 16 Dec is a holiday). usr_jamal is deactivated. Inbox dates are relative to today.

const TANVIR = "usr_tanvir";
const MONIR = "usr_monir";
const RAFI = "usr_rafi";
const FARHAN = "usr_farhan";
const MISBAH = "usr_misbah";
const NADIA = "usr_nadia";
const TAHMINA = "usr_tahmina";

const availability = (as: string | undefined, query: string) => call("GET", `/api/v1/leave/availability?${query}`, as ? { as } : {});

beforeAll(async () => {
  for (const [, seed] of seeds) await seedModule(seed);
});

describe("leave availability", () => {
  const range = "from=2026-11-15&to=2026-11-26";

  it("needs a session", async () => {
    expect((await availability(undefined, `userIds=${TAHMINA}&${range}`)).status).toBe(401);
  });

  it("answers Member, Admin and Superadmin the same, with names and days only", async () => {
    for (const as of [MISBAH, RAFI, TANVIR]) {
      const body = await json<LeaveAvailability>("GET", `/api/v1/leave/availability?userIds=${TAHMINA},${NADIA},${MISBAH}&${range}`, { as });
      expect(body).toEqual({
        from: "2026-11-15",
        to: "2026-11-26",
        onLeave: [{ userId: TAHMINA, name: "Tahmina Akter", days: ["2026-11-17", "2026-11-18", "2026-11-19"] }],
        inactive: [],
      });
    }
  });

  it("redacts: no type, reason, status or request id, for every viewer", async () => {
    for (const as of [MISBAH, FARHAN, TANVIR]) {
      const body = await json<LeaveAvailability>("GET", `/api/v1/leave/availability?userIds=${TAHMINA},${FARHAN}&from=2026-11-15&to=2026-12-31`, { as });
      expect(body.onLeave.length).toBe(2);
      for (const person of body.onLeave) expect(Object.keys(person).sort()).toEqual(["days", "name", "userId"]);
      const text = JSON.stringify(body).toLowerCase();
      for (const word of ["reason", "type", "status", "lvr_", "pending", "sick", "casual"]) expect(text, `${as} ${word}`).not.toContain(word);
    }
  });

  it("does not count pending leave or holidays as days off", async () => {
    const pending = await json<LeaveAvailability>("GET", `/api/v1/leave/availability?userIds=${NADIA}&from=2026-11-22&to=2026-11-26`, { as: TANVIR });
    expect(pending.onLeave).toEqual([]);
    const holiday = await json<LeaveAvailability>("GET", `/api/v1/leave/availability?userIds=${FARHAN}&from=2026-12-13&to=2026-12-18`, { as: MISBAH });
    expect(holiday.onLeave[0]?.days).toEqual(["2026-12-14", "2026-12-15", "2026-12-17"]);
  });

  it("lists deactivated people apart, ignores unknown ids and repeats", async () => {
    const body = await json<LeaveAvailability>("GET", `/api/v1/leave/availability?userIds=usr_jamal,usr_nobody,${TAHMINA},${TAHMINA}&${range}`, { as: MISBAH });
    expect(body.inactive).toEqual(["usr_jamal"]);
    expect(body.onLeave.map((p) => p.userId)).toEqual([TAHMINA]);
  });

  it("allows 50 people and 62 days, and refuses more with 400 in the shared error format", async () => {
    const fifty = Array.from({ length: 50 }, (_, i) => `usr_x${i}`).join(",");
    expect((await availability(MISBAH, `userIds=${fifty}&from=2026-11-01&to=2026-12-31`)).status).toBe(200);
    const bad = [
      `userIds=${fifty},usr_one_more&from=2026-11-01&to=2026-11-02`,
      `userIds=${TAHMINA}&from=2026-11-01&to=2027-01-02`,
      `userIds=${TAHMINA}&from=2026-11-10&to=2026-11-09`,
      `userIds=&from=2026-11-01&to=2026-11-02`,
      `userIds=${TAHMINA}&from=soon&to=2026-11-02`,
      `from=2026-11-01&to=2026-11-02`,
    ];
    for (const query of bad) {
      const res = await availability(MISBAH, query);
      expect(res.status, query).toBe(400);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(body.error.code).toBe("invalid_input");
      expect(body.error.message.length).toBeGreaterThan(0);
    }
  });
});

describe("Home approvals inbox", () => {
  const today = dhakaDayKey(Date.now());
  const home = (as: string) => json<HomeSummary>("GET", "/api/v1/me/home", { as });
  const makeCall = (title: string, closesOn: string, ownerId: string | null) =>
    json<FundOpportunity>("POST", "/api/v1/fund-opportunities", {
      as: TANVIR,
      body: { title, funder: "Test funder", type: "grant", entityId: "lab", amountPoisha: 1_00_000_00, closesOn, link: "https://example.org/call", ownerId },
    });
  let soon: FundOpportunity;
  let later: FundOpportunity;

  beforeAll(async () => {
    later = await makeCall("Closing in six days", addDayKeys(today, 6), NADIA);
    soon = await makeCall("Closing in two days", addDayKeys(today, 2), NADIA);
    await makeCall("Closing in nine days", addDayKeys(today, 9), NADIA);
    await makeCall("Closed yesterday", addDayKeys(today, -1), NADIA);
    await makeCall("Another owner's call", addDayKeys(today, 1), RAFI);
  });

  it("gives a Superadmin expense, leave and funding call items, requests first, calls by deadline", async () => {
    const { approvals } = await home(TANVIR);
    expect(approvals).not.toBeNull();
    const items = approvals!.items;
    expect(new Set(items.map((i) => i.kind))).toEqual(new Set(["expense", "leave", "fund_deadline"]));
    const kinds = items.map((i) => i.kind);
    expect(kinds.lastIndexOf("expense")).toBeLessThan(kinds.indexOf("fund_deadline"));
    expect(kinds.lastIndexOf("leave")).toBeLessThan(kinds.indexOf("fund_deadline"));
    const leave = items.find((i) => i.kind === "leave");
    expect(leave).toMatchObject({ id: "lvr_nadia_pending", from: "2026-11-23", to: "2026-11-24", requester: { id: NADIA } });
    expect(leave && "typeName" in leave && leave.typeName.length).toBeGreaterThan(0);
    // Funding calls: only those closing from today up to 7 days ahead, soonest first.
    const deadlines = items.filter((i) => i.kind === "fund_deadline");
    const titles = deadlines.map((i) => (i.kind === "fund_deadline" ? i.title : ""));
    expect(titles).toEqual(expect.arrayContaining(["Closing in two days", "Closing in six days", "Another owner's call"]));
    expect(titles).not.toContain("Closing in nine days");
    expect(titles).not.toContain("Closed yesterday");
    const days = deadlines.map((i) => (i.kind === "fund_deadline" ? i.closesOn : ""));
    expect([...days].sort()).toEqual(days);
    expect(deadlines.find((i) => i.id === soon.id)).toMatchObject({ funder: "Test funder", closesOn: addDayKeys(today, 2) });
    // Requests are oldest first.
    const asked = items.flatMap((i) => (i.kind === "expense" || i.kind === "leave" ? [i.submittedAt] : []));
    expect([...asked].sort()).toEqual(asked);
  });

  it("keeps the existing fields: waiting (3 expense requests), totalPoisha and a count that covers every kind", async () => {
    const { approvals } = await home(MONIR);
    expect(approvals!.waiting.length).toBe(Math.min(3, approvals!.expenseCount));
    expect(approvals!.totalPoisha).toBeGreaterThan(0);
    const leaveCount = approvals!.items.filter((i) => i.kind === "leave").length;
    const calls = approvals!.items.filter((i) => i.kind === "fund_deadline").length;
    expect(approvals!.count).toBe(approvals!.expenseCount + leaveCount + calls);
  });

  it("shows a Member or Admin no inbox when they own no closing call", async () => {
    expect((await home(MISBAH)).approvals).toBeNull();
    expect((await home(FARHAN)).approvals).toBeNull();
  });

  it("shows the owner of a closing call only their own calls, soonest first, and no leave or expense items", async () => {
    const { approvals } = await home(NADIA);
    expect(approvals).not.toBeNull();
    expect(approvals!.items.map((i) => i.kind)).toEqual(["fund_deadline", "fund_deadline"]);
    expect(approvals!.items.map((i) => i.id)).toEqual([soon.id, later.id]);
    expect(approvals).toMatchObject({ count: 2, expenseCount: 0, totalPoisha: 0, waiting: [] });
    const rafi = await home(RAFI);
    expect(rafi.approvals?.items.map((i) => (i.kind === "fund_deadline" ? i.title : ""))).toEqual(["Another owner's call"]);
  });

  it("caps the list at 10 and counts everything waiting", async () => {
    const before = (await home(TANVIR)).approvals!.count;
    // Twelve more pending leave requests, one working day each, far ahead (Tuesdays).
    for (let i = 0; i < 12; i++) {
      const day = addDayKeys("2027-08-31", i * 7);
      const res = await call("POST", "/api/v1/leave/requests", { as: MISBAH, body: { typeId: "lvt_unpaid", start: day, end: day, part: "full", reason: "Day off." } });
      expect(res.status, day).toBe(200);
      expect(((await res.json()) as LeaveRequest).status).toBe("pending");
    }
    const { approvals } = await home(TANVIR);
    expect(approvals!.items.length).toBe(10);
    expect(approvals!.items.filter((i) => i.kind === "leave").length).toBeGreaterThan(0);
    // Every one of the 12 new requests is counted, though only 10 rows are listed.
    expect(approvals!.count).toBe(before + 12);
  });
});
