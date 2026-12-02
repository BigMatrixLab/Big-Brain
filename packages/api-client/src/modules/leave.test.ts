import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "../client";
import { ApiError } from "../errors";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { resetMockLeave } from "./leave-mock";

// The mock keeps the same rules and permissions as apps/api (see apps/api/test/leave.test.ts).
// "Today" in the mock is Wed 18 Nov 2026.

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

async function message(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "";
  } catch (e) {
    return e instanceof ApiError ? e.message : String(e);
  }
}

const as = (viewerId: string) => setMockSettings({ viewerId });
const ask = (typeId: string, start: string, end: string, extra: Record<string, unknown> = {}) => api.leave.createRequest({ typeId, start, end, reason: "Family matter.", ...extra });

beforeEach(() => {
  resetMockLeave();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => resetMockSettings());

describe("leave (mock): permissions and redaction", () => {
  it("keeps the Superadmin calls from Members and Admins", async () => {
    for (const who of ["usr_misbah", "usr_farhan"]) {
      as(who);
      expect(await code(api.leave.listRequests())).toBe("forbidden");
      expect(await code(api.leave.approve("lvr_nadia_pending"))).toBe("forbidden");
      expect(await code(api.leave.decline("lvr_nadia_pending", { note: "No" }))).toBe("forbidden");
      expect(await code(api.leave.record({ userId: "usr_nadia", typeId: "lvt_sick", start: "2026-11-09", end: "2026-11-09", reason: "Was ill." }))).toBe("forbidden");
      expect(await code(api.leave.createType({ name: "Study", code: "study", yearlyHalfDays: 4, counts: "working_days", needsEligibility: false, requiresNoteOverDays: null }))).toBe("forbidden");
      expect(await code(api.leave.createHoliday({ day: "2026-12-01", name: "Sample" }))).toBe("forbidden");
      expect(await code(api.leave.adjust({ userId: "usr_nadia", typeId: "lvt_casual", year: 2026, halfDays: 2, note: "Extra day" }))).toBe("forbidden");
      expect(await code(api.leave.setEligibility({ userId: "usr_nadia", typeId: "lvt_maternity", eligible: true }))).toBe("forbidden");
      expect(await code(api.leave.person("usr_nadia"))).toBe("forbidden");
    }
  });

  it("shows Members 'On leave' only and Superadmins the type, reason and pending", async () => {
    const from = "2026-11-15";
    const to = "2026-12-31";
    const member = await api.leave.calendar({ from, to });
    expect(member.entries.map((e) => e.id).sort()).toEqual(["lvr_farhan_next_month", "lvr_tahmina_this_week"]);
    for (const e of member.entries) {
      expect(e.redacted).toBe(true);
      expect(e).not.toHaveProperty("reason");
      expect(e).not.toHaveProperty("type");
    }
    expect(member.holidays.map((h) => h.day)).toContain("2026-12-16");
    as("usr_tahmina");
    expect((await api.leave.calendar({ from, to })).entries.find((e) => e.id === "lvr_tahmina_this_week")).toMatchObject({ redacted: false, type: { code: "annual" }, reason: "Short trip home." });
    as("usr_tanvir");
    const admin = await api.leave.calendar({ from, to });
    expect(admin.entries.map((e) => e.id).sort()).toEqual(["lvr_farhan_next_month", "lvr_nadia_pending", "lvr_tahmina_this_week"]);
    expect(admin.entries.find((e) => e.id === "lvr_nadia_pending")).toMatchObject({ redacted: false, status: "pending", type: { code: "casual" } });
    expect((await api.leave.calendar({ from, to, entity: "lab" })).entries.map((e) => e.person.id).sort()).toEqual(["usr_nadia", "usr_tahmina"]);
    expect(await code(api.leave.calendar({ from: "2026-01-01", to: "2026-12-31" }))).toBe("invalid_input");
  });

  it("keeps other people's requests to the person and Superadmins", async () => {
    expect(await code(api.leave.getRequest("lvr_nadia_pending"))).toBe("not_found");
    expect((await api.leave.me()).requests.map((r) => r.id)).toEqual(["lvr_misbah_declined"]);
    as("usr_nadia");
    expect((await api.leave.getRequest("lvr_nadia_pending")).overlapping).toEqual([]);
    as("usr_tanvir");
    const sheet = await api.leave.getRequest("lvr_nadia_pending");
    expect(sheet.balances.map((b) => b.type.code)).toEqual(["casual", "sick", "annual", "maternity", "unpaid"]);
    const all = await api.leave.listRequests();
    expect(all[0]?.id).toBe("lvr_nadia_pending");
    expect(all).toHaveLength(4);
    expect((await api.leave.listRequests({ status: "declined" })).map((r) => r.id)).toEqual(["lvr_misbah_declined"]);
  });
});

describe("leave (mock): balances and rules", () => {
  it("computes balances with pending apart, leaving out maternity until eligible", async () => {
    as("usr_farhan");
    const farhan = await api.leave.me({ year: 2026 });
    expect(farhan.balances.find((b) => b.type.code === "annual")).toMatchObject({ usedHalfDays: 6, leftHalfDays: 24 });
    expect(farhan.balances.some((b) => b.type.code === "maternity")).toBe(false);
    expect(farhan.balances.find((b) => b.type.code === "unpaid")).toMatchObject({ yearlyHalfDays: null, leftHalfDays: null });
    as("usr_nadia");
    expect((await api.leave.me()).balances.find((b) => b.type.code === "casual")).toMatchObject({ pendingHalfDays: 4, leftHalfDays: 20 });
  });

  it("previews the days, leaving out weekends and holidays, and the balance after", async () => {
    expect(await api.leave.preview({ typeId: "lvt_casual", start: "2026-11-22", end: "2026-11-26" })).toMatchObject({ halfDays: 10, leftHalfDays: 20, afterHalfDays: 10, overBalance: false, problem: null });
    expect(await api.leave.preview({ typeId: "lvt_annual", start: "2026-12-14", end: "2026-12-17" })).toMatchObject({ halfDays: 6, afterHalfDays: 24 });
    expect((await api.leave.preview({ typeId: "lvt_casual", start: "2026-11-20", end: "2026-11-21" })).problem).toMatch(/weekend or holidays/);
    expect((await api.leave.preview({ typeId: "lvt_casual", start: "2026-11-10", end: "2026-11-11" })).problem).toMatch(/from today/);
    expect((await api.leave.preview({ typeId: "lvt_casual", start: "2026-11-18", end: "2026-11-18", part: "pm" })).halfDays).toBe(1);
  });

  it("refuses going over the balance except for Unpaid, with the same words as the API", async () => {
    expect(await message(ask("lvt_casual", "2026-11-22", "2026-12-10"))).toBe("You have 10 days of casual leave left and this asks for 15 days. Ask for fewer days or pick Unpaid.");
    expect(await ask("lvt_unpaid", "2026-11-22", "2026-12-10")).toMatchObject({ status: "pending", halfDays: 30 });
  });

  it("refuses overlap, bad input and a half day on a range", async () => {
    await ask("lvt_casual", "2026-12-06", "2026-12-07");
    expect(await message(ask("lvt_sick", "2026-12-07", "2026-12-08"))).toMatch(/already have leave on these days/);
    expect(await code(ask("lvt_casual", "2026-12-20", "2026-12-20", { reason: "ab" }))).toBe("invalid_input");
    expect(await code(ask("lvt_casual", "2026-12-21", "2026-12-20"))).toBe("invalid_input");
    expect(await code(ask("lvt_casual", "2026-12-20", "2026-12-21", { part: "am" }))).toBe("invalid_input");
    expect(await code(ask("lvt_nope", "2026-12-20", "2026-12-20"))).toBe("invalid_input");
    expect(await code(ask("lvt_maternity", "2026-12-20", "2026-12-20"))).toBe("invalid_input");
  });

  it("splits a request that crosses 31 December across the years", async () => {
    const r = await ask("lvt_annual", "2026-12-30", "2027-01-03");
    expect(r.halfDays).toBe(6);
    expect((await api.leave.me({ year: 2026 })).balances.find((b) => b.type.code === "annual")?.pendingHalfDays).toBe(4);
    expect((await api.leave.me({ year: 2027 })).balances.find((b) => b.type.code === "annual")?.pendingHalfDays).toBe(2);
  });
});

describe("leave (mock): asking, withdrawing, cancelling and deciding", () => {
  it("withdraws a pending request once, and only for the person", async () => {
    const r = await ask("lvt_casual", "2026-12-13", "2026-12-13");
    expect(r).toMatchObject({ status: "pending", canWithdraw: true });
    as("usr_ayesha");
    expect(await code(api.leave.withdraw(r.id))).toBe("not_found");
    as("usr_misbah");
    expect(await api.leave.withdraw(r.id)).toMatchObject({ status: "withdrawn", canWithdraw: false });
    expect(await code(api.leave.withdraw(r.id))).toBe("conflict");
    expect(await ask("lvt_casual", "2026-12-13", "2026-12-13")).toMatchObject({ status: "pending" });
  });

  it("restores a withdrawn request (the same one) for the person, within 10 minutes, if the days are free", async () => {
    const r = await ask("lvt_casual", "2099-01-04", "2099-01-04");
    await api.leave.withdraw(r.id);
    as("usr_ayesha");
    expect(await code(api.leave.restore(r.id))).toBe("not_found");
    as("usr_misbah");
    const back = await api.leave.restore(r.id);
    expect(back).toMatchObject({ id: r.id, status: "pending", canWithdraw: true });
    expect((await api.leave.getRequest(r.id)).history[0]).toMatchObject({ action: "restored" });
    expect(await code(api.leave.restore(r.id))).toBe("conflict");
    // Taken days: another request of theirs now holds them.
    await api.leave.withdraw(r.id);
    const other = await ask("lvt_casual", "2099-01-04", "2099-01-04");
    expect(await message(api.leave.restore(r.id))).toMatch(/already have leave on these days/);
    await api.leave.withdraw(other.id);
    // After 10 minutes it is too late.
    const later = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 11 * 60_000);
    try {
      expect(await message(api.leave.restore(r.id))).toMatch(/10 minutes/);
    } finally {
      later.mockRestore();
    }
    expect(await api.leave.restore(r.id)).toMatchObject({ status: "pending" });
  });

  it("does not restore approved-then-cancelled leave", async () => {
    as("usr_farhan");
    await api.leave.cancel("lvr_farhan_next_month");
    expect(await code(api.leave.restore("lvr_farhan_next_month"))).toBe("conflict");
  });

  it("cancels approved leave before it starts, and only a Superadmin after", async () => {
    as("usr_tahmina");
    expect(await code(api.leave.cancel("lvr_tahmina_this_week"))).toBe("forbidden");
    as("usr_farhan");
    expect(await api.leave.cancel("lvr_farhan_next_month")).toMatchObject({ status: "cancelled" });
    expect((await api.leave.me()).balances.find((b) => b.type.code === "annual")).toMatchObject({ usedHalfDays: 0, leftHalfDays: 30 });
    as("usr_tanvir");
    expect(await api.leave.cancel("lvr_tahmina_this_week", { note: "Needed for the audit week." })).toMatchObject({ status: "cancelled", decisionNote: "Needed for the audit week." });
    expect(await code(api.leave.cancel("lvr_nadia_pending"))).toBe("conflict");
  });

  it("approves once, declines only with a reason, and not your own request", async () => {
    as("usr_tanvir");
    expect(await api.leave.approve("lvr_nadia_pending")).toMatchObject({ status: "approved", decidedBy: { id: "usr_tanvir" }, selfApproved: false });
    expect(await code(api.leave.approve("lvr_nadia_pending"))).toBe("conflict");
    as("usr_misbah");
    const r = await ask("lvt_sick", "2026-12-20", "2026-12-20");
    as("usr_tanvir");
    expect(await code(api.leave.decline(r.id, { note: "" }))).toBe("invalid_input");
    expect(await api.leave.decline(r.id, { note: "Release week, please move it." })).toMatchObject({ status: "declined", decisionNote: "Release week, please move it." });
    const mine = await ask("lvt_casual", "2026-12-01", "2026-12-01");
    expect(await code(api.leave.approve(mine.id))).toBe("forbidden");
    expect(await code(api.leave.decline(mine.id, { note: "No way" }))).toBe("forbidden");
    as("usr_monir");
    expect(await api.leave.approve(mine.id)).toMatchObject({ status: "approved" });
  });

  it("checks the balance again when approving", async () => {
    as("usr_ayesha");
    const a = await ask("lvt_casual", "2027-01-03", "2027-01-14");
    const b = await ask("lvt_casual", "2027-01-17", "2027-01-18");
    as("usr_tanvir");
    await api.leave.approve(a.id);
    expect(await message(api.leave.approve(b.id))).toMatch(/Ayesha Rahman has 0 days of casual leave left/);
  });

  it("records leave for someone at once, even in the past, but not for yourself", async () => {
    as("usr_tanvir");
    const body = { userId: "usr_misbah", typeId: "lvt_sick", start: "2026-11-09", end: "2026-11-10", reason: "Was ill, told by phone." };
    expect(await api.leave.record(body)).toMatchObject({ status: "approved", halfDays: 4, recordedBy: { id: "usr_tanvir" } });
    expect(await code(api.leave.record(body))).toBe("invalid_input");
    expect(await code(api.leave.record({ ...body, userId: "usr_tanvir", start: "2026-11-01", end: "2026-11-01" }))).toBe("invalid_input");
    as("usr_misbah");
    expect((await api.leave.me()).balances.find((b) => b.type.code === "sick")).toMatchObject({ usedHalfDays: 4, leftHalfDays: 24 });
  });

  it("attaches an uploaded file and refuses an unknown one", async () => {
    const fileId = await api.leave.uploadAttachment(new Blob(["note"], { type: "application/pdf" }), "note.pdf");
    const r = await ask("lvt_sick", "2026-12-27", "2026-12-27", { attachmentFileId: fileId });
    expect(r.attachment).toMatchObject({ fileId, name: "note.pdf", contentType: "application/pdf" });
    expect(await code(ask("lvt_sick", "2026-12-28", "2026-12-28", { attachmentFileId: "fil_unknown" }))).toBe("invalid_input");
  });
});

describe("leave (mock): settings", () => {
  beforeEach(() => as("usr_tanvir"));

  it("adds, edits and retires a type", async () => {
    const made = await api.leave.createType({ name: "Study", code: "study", yearlyHalfDays: 6, counts: "working_days", needsEligibility: false, requiresNoteOverDays: null });
    expect(await code(api.leave.createType({ name: "Study", code: "study", yearlyHalfDays: 6, counts: "working_days", needsEligibility: false, requiresNoteOverDays: null }))).toBe("conflict");
    expect(await api.leave.updateType(made.id, { name: "Study leave", yearlyHalfDays: 8 })).toMatchObject({ name: "Study leave", yearlyHalfDays: 8, code: "study" });
    await api.leave.updateType(made.id, { retired: true });
    as("usr_misbah");
    expect((await api.leave.listTypes()).map((t) => t.code)).toEqual(["casual", "sick", "annual", "unpaid"]);
    expect(await code(ask(made.id, "2026-12-08", "2026-12-08"))).toBe("invalid_input");
  });

  it("excludes holidays by entity from the count", async () => {
    const both = await api.leave.createHoliday({ day: "2026-12-15", name: "Company day" });
    const lab = await api.leave.createHoliday({ day: "2026-12-14", name: "Lab retreat", entityId: "lab" });
    // Tanvir is in both entities, so the Lab-only holiday applies to him too.
    expect((await api.leave.preview({ typeId: "lvt_annual", start: "2026-12-14", end: "2026-12-17" })).halfDays).toBe(2);
    as("usr_misbah");
    expect((await api.leave.preview({ typeId: "lvt_annual", start: "2026-12-14", end: "2026-12-17" })).halfDays).toBe(4);
    as("usr_nadia");
    expect((await api.leave.preview({ typeId: "lvt_annual", start: "2026-12-14", end: "2026-12-14" })).problem).toMatch(/weekend or holidays/);
    as("usr_tanvir");
    await api.leave.deleteHoliday(both.id);
    await api.leave.deleteHoliday(lab.id);
    expect(await code(api.leave.deleteHoliday(both.id))).toBe("not_found");
    expect((await api.leave.preview({ typeId: "lvt_annual", start: "2026-12-14", end: "2026-12-17" })).halfDays).toBe(6);
    expect((await api.leave.listHolidays(2027)).every((h) => h.day.startsWith("2027"))).toBe(true);
  });

  it("turns maternity on for a person and counts calendar days", async () => {
    expect(await code(api.leave.setEligibility({ userId: "usr_ayesha", typeId: "lvt_casual", eligible: true }))).toBe("invalid_input");
    const on = await api.leave.setEligibility({ userId: "usr_ayesha", typeId: "lvt_maternity", eligible: true });
    expect(on.eligibleTypeIds).toEqual(["lvt_maternity"]);
    as("usr_ayesha");
    expect((await api.leave.me()).balances.find((b) => b.type.code === "maternity")).toMatchObject({ yearlyHalfDays: 224, leftHalfDays: 224 });
    expect(await api.leave.preview({ typeId: "lvt_maternity", start: "2026-12-01", end: "2026-12-07" })).toMatchObject({ halfDays: 14, afterHalfDays: 210 });
  });

  it("adjusts a balance with a note, newest first", async () => {
    const body = { userId: "usr_misbah", typeId: "lvt_casual", year: 2026, halfDays: 4, note: "Worked the Eid holiday." };
    expect(await code(api.leave.adjust({ ...body, note: "" }))).toBe("invalid_input");
    expect(await code(api.leave.adjust({ ...body, halfDays: 0 }))).toBe("invalid_input");
    await api.leave.adjust(body);
    const after = await api.leave.adjust({ ...body, halfDays: -6, note: "Used 3 days not logged." });
    expect(after.balances.find((b) => b.type.code === "casual")).toMatchObject({ adjustmentHalfDays: -2, leftHalfDays: 18 });
    expect(after.adjustments.map((a) => a.halfDays)).toEqual([-6, 4]);
  });
});
