import { schema } from "@big-brain/db";
import type { LeaveRequest, LeaveRequestDetail } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { clock } from "../src/modules/finance/rules";
import { seed as leaveSeed } from "../src/modules/leave/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Undo on withdraw (docs/01-product/connected-plan.md, Phase 5): the same request comes back, within 10 minutes.
// Days are in 2099 so the tests do not age. Working days are Sunday to Thursday: 4 Jan 2099 is a Sunday.

const TANVIR = "usr_tanvir";
const MISBAH = "usr_misbah";
const AYESHA = "usr_ayesha";
const MINUTE = 60_000;
const NOW = Date.parse("2026-11-18T04:30:00Z");

const ask = (as: string, start: string, end = start) =>
  json<LeaveRequest>("POST", "/api/v1/leave/requests", { as, body: { typeId: "lvt_casual", start, end, part: "full", reason: "Family matter." } });
const withdraw = (as: string, id: string) => json<LeaveRequest>("POST", `/api/v1/leave/requests/${id}/withdraw`, { as });
const restore = (as: string, id: string) => call("POST", `/api/v1/leave/requests/${id}/restore`, { as });
const notices = (userId: string) => db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.kind, "leave_requested"))).all();
const historyOf = (id: string) => db().select().from(schema.leaveRequestHistory).where(eq(schema.leaveRequestHistory.requestId, id)).all();
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string; message: string } }).error;

/** Pretends the withdraw happened this long ago. */
async function withdrewAgo(id: string, ms: number): Promise<void> {
  const h = schema.leaveRequestHistory;
  // Earlier rows move back too, so the withdraw stays the latest one.
  await db().update(h).set({ changedAt: Date.now() - ms - MINUTE }).where(eq(h.requestId, id));
  await db().update(h).set({ changedAt: Date.now() - ms }).where(and(eq(h.requestId, id), eq(h.action, "withdrawn")));
}

beforeAll(async () => {
  clock.now = () => NOW;
  await seedPeople();
  await seedModule(leaveSeed);
});

describe("leave restore", () => {
  it("brings the same request back to pending, writes history and asks the approvers again", async () => {
    const r = await ask(AYESHA, "2099-01-04");
    await withdraw(AYESHA, r.id);
    const before = (await notices(TANVIR)).length;
    const back = await json<LeaveRequest>("POST", `/api/v1/leave/requests/${r.id}/restore`, { as: AYESHA });
    expect(back).toMatchObject({ id: r.id, status: "pending", canWithdraw: true, halfDays: r.halfDays });
    expect((await historyOf(r.id)).map((h) => h.action).sort()).toEqual(["requested", "restored", "withdrawn"]);
    expect((await notices(TANVIR)).length).toBe(before + 1);
    const detail = await json<LeaveRequestDetail>("GET", `/api/v1/leave/requests/${r.id}`, { as: AYESHA });
    expect(detail.history[0]?.action).toBe("restored");
    // Back to pending, so a second restore is refused; it can be withdrawn and restored again.
    expect((await restore(AYESHA, r.id)).status).toBe(409);
    await withdraw(AYESHA, r.id);
    expect((await restore(AYESHA, r.id)).status).toBe(200);
  });

  it("is only for the person, and needs a session", async () => {
    const r = await ask(AYESHA, "2099-01-05");
    await withdraw(AYESHA, r.id);
    expect((await call("POST", `/api/v1/leave/requests/${r.id}/restore`)).status).toBe(401);
    expect((await restore(MISBAH, r.id)).status).toBe(404);
    expect((await restore(TANVIR, r.id)).status).toBe(404);
    expect((await restore(AYESHA, "lvr_missing")).status).toBe(404);
  });

  it("refuses after 10 minutes and says to ask again", async () => {
    const r = await ask(AYESHA, "2099-01-06");
    await withdraw(AYESHA, r.id);
    await withdrewAgo(r.id, 9 * MINUTE);
    expect((await restore(AYESHA, r.id)).status).toBe(200);
    await withdraw(AYESHA, r.id);
    await withdrewAgo(r.id, 11 * MINUTE);
    const res = await restore(AYESHA, r.id);
    expect(res.status).toBe(409);
    expect((await errorOf(res)).message).toMatch(/10 minutes.*Ask for the leave again/);
  });

  it("refuses when the days are taken by another request of theirs", async () => {
    const r = await ask(AYESHA, "2099-01-07");
    await withdraw(AYESHA, r.id);
    const other = await ask(AYESHA, "2099-01-07");
    const res = await restore(AYESHA, r.id);
    expect(res.status).toBe(409);
    expect((await errorOf(res)).message).toMatch(/already have leave on these days/);
    // A withdrawn request of theirs does not block it.
    await withdraw(AYESHA, other.id);
    expect((await restore(AYESHA, r.id)).status).toBe(200);
  });

  it("refuses once the days have started", async () => {
    const r = await ask(AYESHA, "2099-01-08");
    await withdraw(AYESHA, r.id);
    clock.now = () => Date.parse("2099-01-09T04:30:00Z");
    try {
      const res = await restore(AYESHA, r.id);
      expect(res.status).toBe(409);
      expect((await errorOf(res)).message).toMatch(/already started/);
    } finally {
      clock.now = () => NOW;
    }
  });

  it("does not restore approved-then-cancelled or declined requests", async () => {
    const r = await ask(MISBAH, "2099-02-01");
    await json("POST", `/api/v1/leave/requests/${r.id}/approve`, { as: TANVIR, body: {} });
    await json("POST", `/api/v1/leave/requests/${r.id}/cancel`, { as: MISBAH, body: {} });
    expect((await restore(MISBAH, r.id)).status).toBe(409);
    const d = await ask(MISBAH, "2099-02-02");
    await json("POST", `/api/v1/leave/requests/${d.id}/decline`, { as: TANVIR, body: { note: "Release week, please move it." } });
    expect((await restore(MISBAH, d.id)).status).toBe(409);
  });
});
