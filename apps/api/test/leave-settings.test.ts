import { env } from "cloudflare:test";
import { schema } from "@big-brain/db";
import { addDayKeys, dhakaDayKey } from "@big-brain/shared";
import type { Holiday, LeaveMe, LeavePersonSettings, LeavePreview, LeaveRequest, LeaveType, NotificationPrefRow } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as leaveSeed } from "../src/modules/leave/seed";
import { clock } from "../src/modules/finance/rules";
import { seed as logbookSeed } from "../src/modules/logbook/seed";
import { missingWeeksFor, weekStateFor, logBookGrid } from "../src/modules/logbook/service";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

/** Superadmin activity emails (feature-plan.md) are governed by their own settings, not the Leave row. */
const isActivityEmail = (payload: unknown) => JSON.stringify(payload).includes("Change these emails in Settings > Notifications.");

// Leave settings (types, holidays, adjustments, eligibility) and the Log Book exemption. Demo clock: Wed 18 Nov 2026.

const TANVIR = "usr_tanvir";
const FARHAN = "usr_farhan";
const MISBAH = "usr_misbah";
const NADIA = "usr_nadia";
const AYESHA = "usr_ayesha";
const NOW = Date.parse("2026-11-18T04:30:00Z");

const record = (userId: string, start: string, end: string, typeId = "lvt_casual") =>
  json<LeaveRequest>("POST", "/api/v1/leave/records", { as: TANVIR, body: { userId, typeId, start, end, reason: "Taken without asking." } });
const preview = (as: string, typeId: string, start: string, end: string) => json<LeavePreview>("GET", `/api/v1/leave/preview?typeId=${typeId}&start=${start}&end=${end}`, { as });
const audits = (action: string) => db().select().from(schema.auditLog).where(eq(schema.auditLog.action, action)).all();

beforeAll(async () => {
  clock.now = () => NOW;
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(logbookSeed);
  await seedModule(leaveSeed);
});

describe("leave settings: types", () => {
  it("lets everyone read the types they can ask for, and Superadmins all of them", async () => {
    expect((await json<LeaveType[]>("GET", "/api/v1/leave/types", { as: MISBAH })).map((t) => t.code)).toEqual(["casual", "sick", "annual", "unpaid"]);
    expect((await json<LeaveType[]>("GET", "/api/v1/leave/types", { as: TANVIR })).map((t) => t.code)).toEqual(["casual", "sick", "annual", "maternity", "unpaid"]);
  });

  it("adds, edits and retires a type, never deleting it, and audits each change", async () => {
    const body = { name: "Study", code: "study", yearlyHalfDays: 6, counts: "working_days", needsEligibility: false, requiresNoteOverDays: null };
    const made = await json<LeaveType>("POST", "/api/v1/leave/types", { as: TANVIR, body });
    expect(made).toMatchObject({ name: "Study", yearlyHalfDays: 6, retired: false });
    expect((await call("POST", "/api/v1/leave/types", { as: TANVIR, body })).status).toBe(409);
    expect((await call("POST", "/api/v1/leave/types", { as: TANVIR, body: { ...body, code: "Bad Code!" } })).status).toBe(400);
    const renamed = await json<LeaveType>("PATCH", `/api/v1/leave/types/${made.id}`, { as: TANVIR, body: { name: "Study leave", yearlyHalfDays: 8 } });
    expect(renamed).toMatchObject({ name: "Study leave", yearlyHalfDays: 8, code: "study" });
    expect(await preview(MISBAH, made.id, "2026-12-08", "2026-12-08")).toMatchObject({ halfDays: 2, leftHalfDays: 8, afterHalfDays: 6 });
    const retired = await json<LeaveType>("PATCH", `/api/v1/leave/types/${made.id}`, { as: TANVIR, body: { retired: true } });
    expect(retired.retired).toBe(true);
    expect((await json<LeaveType[]>("GET", "/api/v1/leave/types", { as: MISBAH })).some((t) => t.id === made.id)).toBe(false);
    expect((await json<LeaveType[]>("GET", "/api/v1/leave/types", { as: TANVIR })).some((t) => t.id === made.id)).toBe(true);
    expect((await call("POST", "/api/v1/leave/requests", { as: MISBAH, body: { typeId: made.id, start: "2026-12-08", end: "2026-12-08", reason: "Exam day." } })).status).toBe(400);
    expect((await call("PATCH", "/api/v1/leave/types/lvt_nope", { as: TANVIR, body: { name: "Nope" } })).status).toBe(404);
    expect(await db().select().from(schema.leaveTypes).where(eq(schema.leaveTypes.id, made.id)).all()).toHaveLength(1);
    expect(await audits("leave.type_changed")).toHaveLength(3);
  });
});

describe("leave settings: holidays", () => {
  it("excludes holidays from the count, by entity, and keeps removed ones as soft deletes", async () => {
    expect((await json<Holiday[]>("GET", "/api/v1/leave/holidays?year=2026", { as: MISBAH })).map((h) => h.day)).toContain("2026-12-25");
    expect((await json<Holiday[]>("GET", "/api/v1/leave/holidays?year=2027", { as: MISBAH })).every((h) => h.day.startsWith("2027"))).toBe(true);
    // Mon 14 to Thu 17 Dec: only Victory Day (the 16th) is out.
    expect((await preview(MISBAH, "lvt_annual", "2026-12-14", "2026-12-17")).halfDays).toBe(6);
    const both = await json<Holiday>("POST", "/api/v1/leave/holidays", { as: TANVIR, body: { day: "2026-12-15", name: "Company day" } });
    expect(both).toMatchObject({ day: "2026-12-15", entityId: null });
    expect((await preview(MISBAH, "lvt_annual", "2026-12-14", "2026-12-17")).halfDays).toBe(4);
    // A Lab-only holiday does not apply to a Company person.
    const lab = await json<Holiday>("POST", "/api/v1/leave/holidays", { as: TANVIR, body: { day: "2026-12-14", name: "Lab retreat", entityId: "lab" } });
    expect((await preview(MISBAH, "lvt_annual", "2026-12-14", "2026-12-14")).halfDays).toBe(2);
    expect((await preview(NADIA, "lvt_annual", "2026-12-14", "2026-12-14")).problem).toMatch(/weekend or holidays/);
    const renamed = await json<Holiday>("PATCH", `/api/v1/leave/holidays/${lab.id}`, { as: TANVIR, body: { day: "2026-12-14", name: "Lab retreat day", entityId: "lab" } });
    expect(renamed.name).toBe("Lab retreat day");
    for (const id of [both.id, lab.id]) expect((await call("DELETE", `/api/v1/leave/holidays/${id}`, { as: TANVIR })).status).toBe(204);
    expect((await call("DELETE", `/api/v1/leave/holidays/${both.id}`, { as: TANVIR })).status).toBe(404);
    expect((await preview(MISBAH, "lvt_annual", "2026-12-14", "2026-12-17")).halfDays).toBe(6);
    const row = await db().select().from(schema.holidays).where(eq(schema.holidays.id, both.id)).get();
    expect(row?.deletedAt).not.toBeNull();
    expect(row?.deletedBy).toBe(TANVIR);
    expect(await audits("leave.holiday_changed")).toHaveLength(5);
  });
});

describe("leave settings: eligibility and maternity", () => {
  it("shows maternity only to people a Superadmin turns it on for, and counts calendar days", async () => {
    expect((await call("POST", "/api/v1/leave/requests", { as: AYESHA, body: { typeId: "lvt_maternity", start: "2026-12-01", end: "2026-12-07", reason: "Expecting." } })).status).toBe(400);
    expect((await call("PUT", "/api/v1/leave/eligibility", { as: TANVIR, body: { userId: AYESHA, typeId: "lvt_casual", eligible: true } })).status).toBe(400);
    const on = await json<LeavePersonSettings>("PUT", "/api/v1/leave/eligibility", { as: TANVIR, body: { userId: AYESHA, typeId: "lvt_maternity", eligible: true } });
    expect(on.eligibleTypeIds).toEqual(["lvt_maternity"]);
    const mine = await json<LeaveMe>("GET", "/api/v1/leave/me?year=2026", { as: AYESHA });
    expect(mine.balances.find((b) => b.type.code === "maternity")).toMatchObject({ yearlyHalfDays: 224, leftHalfDays: 224 });
    // Tue 1 to Mon 7 Dec: 7 calendar days, weekend included.
    expect(await preview(AYESHA, "lvt_maternity", "2026-12-01", "2026-12-07")).toMatchObject({ halfDays: 14, afterHalfDays: 210 });
    // 112 calendar days fit; one more does not (the leave runs into 2027, so each year is checked).
    expect((await preview(AYESHA, "lvt_maternity", "2026-12-01", "2027-03-22")).problem).toBeNull();
    const off = await json<LeavePersonSettings>("PUT", "/api/v1/leave/eligibility", { as: TANVIR, body: { userId: AYESHA, typeId: "lvt_maternity", eligible: false } });
    expect(off.eligibleTypeIds).toEqual([]);
    expect((await json<LeaveMe>("GET", "/api/v1/leave/me?year=2026", { as: AYESHA })).balances.some((b) => b.type.code === "maternity")).toBe(false);
    expect(await audits("leave.eligibility_changed")).toHaveLength(2);
  });
});

describe("leave settings: balance adjustments", () => {
  it("adds and takes away days with a note, shows them in the balance and audits them", async () => {
    const body = { userId: MISBAH, typeId: "lvt_casual", year: 2026, halfDays: 4, note: "Worked the Eid holiday." };
    expect((await call("POST", "/api/v1/leave/adjustments", { as: TANVIR, body: { ...body, note: "" } })).status).toBe(400);
    expect((await call("POST", "/api/v1/leave/adjustments", { as: TANVIR, body: { ...body, halfDays: 0 } })).status).toBe(400);
    expect((await call("POST", "/api/v1/leave/adjustments", { as: TANVIR, body: { ...body, halfDays: 1.5 } })).status).toBe(400);
    const plus = await json<LeavePersonSettings>("POST", "/api/v1/leave/adjustments", { as: TANVIR, body });
    expect(plus.balances.find((b) => b.type.code === "casual")).toMatchObject({ adjustmentHalfDays: 4, leftHalfDays: 24 });
    const minus = await json<LeavePersonSettings>("POST", "/api/v1/leave/adjustments", { as: TANVIR, body: { ...body, halfDays: -6, note: "Used 3 days not logged." } });
    expect(minus.balances.find((b) => b.type.code === "casual")).toMatchObject({ adjustmentHalfDays: -2, leftHalfDays: 18 });
    expect(minus.adjustments.map((a) => [a.halfDays, a.note, a.by.id])).toEqual([[-6, "Used 3 days not logged.", TANVIR], [4, "Worked the Eid holiday.", TANVIR]]);
    expect((await json<LeaveMe>("GET", "/api/v1/leave/me?year=2026", { as: MISBAH })).balances.find((b) => b.type.code === "casual")?.leftHalfDays).toBe(18);
    expect((await json<LeaveMe>("GET", "/api/v1/leave/me?year=2027", { as: MISBAH })).balances.find((b) => b.type.code === "casual")?.leftHalfDays).toBe(20);
    expect((await json<LeavePersonSettings>("GET", `/api/v1/leave/people/${MISBAH}?year=2026`, { as: TANVIR })).adjustments).toHaveLength(2);
    expect(await audits("leave.adjusted")).toHaveLength(2);
  });
});

describe("leave: Log Book exemption", () => {
  it("does not mark a week late or missing when all its working days are leave, and leaves partial weeks alone", async () => {
    // Misbah is missing the weeks of 25 Oct and 8 Nov; Nadia the week of 8 Nov.
    expect((await missingWeeksFor(db(), MISBAH, NOW)).map((w) => w.weekId)).toEqual(["2026-10-25", "2026-11-08"]);
    // Sun 8 to Wed 11 Nov only: Thursday is still a working day, so the week stays missing.
    await record(MISBAH, "2026-11-08", "2026-11-11");
    expect((await missingWeeksFor(db(), MISBAH, NOW)).map((w) => w.weekId)).toEqual(["2026-10-25", "2026-11-08"]);
    expect(await weekStateFor(db(), MISBAH, "2026-11-08", NOW)).toBe("missing");
    // Thursday too: the whole week is leave.
    await record(MISBAH, "2026-11-12", "2026-11-12", "lvt_sick");
    expect((await missingWeeksFor(db(), MISBAH, NOW)).map((w) => w.weekId)).toEqual(["2026-10-25"]);
    expect(await weekStateFor(db(), MISBAH, "2026-11-08", NOW)).toBe("exempt");
    const grid = await logBookGrid(db(), 10, "all", { nowMs: NOW });
    const row = grid.rows.find((r) => r.person.id === MISBAH);
    expect(row?.states["2026-11-08"]).toBe("exempt");
    expect(row?.states["2026-10-25"]).toBe("missing");
    expect(row?.missingCount).toBe(1);
    // Someone else's leave does not excuse Nadia.
    expect((await missingWeeksFor(db(), NADIA, NOW)).map((w) => w.weekId)).toEqual(["2026-11-08"]);
  });

  it("counts company holidays as days off, so holidays plus leave can cover a week", async () => {
    // Sun 15 to Thu 19 Nov: closures on Sun and Mon, Misbah on leave Tue to Thu.
    const week = "2026-11-15";
    expect(await weekStateFor(db(), MISBAH, week, NOW)).toBe("draft");
    for (const day of ["2026-11-15", "2026-11-16"]) await json("POST", "/api/v1/leave/holidays", { as: TANVIR, body: { day, name: "Sample closure" } });
    await record(MISBAH, "2026-11-17", "2026-11-19");
    const after = Date.parse("2026-11-20T10:00:00Z");
    expect(await weekStateFor(db(), MISBAH, week, after)).toBe("exempt");
    expect(await weekStateFor(db(), NADIA, week, after)).toBe("missing");
    expect(await weekStateFor(db(), FARHAN, week, after)).toBe("submitted");
    expect((await missingWeeksFor(db(), MISBAH, after)).map((w) => w.weekId)).not.toContain(week);
  });

  it("sends no Friday reminder for a week that is fully on leave", async () => {
    (env as { CRON_SECRET?: string }).CRON_SECRET = "test-cron-secret";
    // Imran has weeks missing; cover every week up to and past today with approved leave.
    const today = dhakaDayKey(Date.now());
    await record("usr_imran", "2026-09-13", addDayKeys(today, 14), "lvt_unpaid");
    const res = await call("POST", "/api/internal/jobs/logbook-reminder", { headers: { "x-cron-secret": "test-cron-secret" } });
    expect(res.status).toBe(200);
    const reminded = await db().select().from(schema.logbookReminders).all();
    expect(reminded.some((r) => r.userId === "usr_imran")).toBe(false);
    expect(reminded.some((r) => r.userId === MISBAH)).toBe(true);
  });
});

describe("leave: notification settings", () => {
  it("adds a Leave row, on by default for in-app, email and push", async () => {
    const rows = await json<NotificationPrefRow[]>("GET", "/api/v1/me/notification-preferences", { as: MISBAH });
    expect(rows.find((r) => r.event === "leave")).toMatchObject({ label: "Leave", inApp: { state: "on" }, email: { state: "on" }, push: { state: "on" } });
    // Turning email off for Leave stops the email for a request, and still leaves the in-app row.
    await json("PATCH", "/api/v1/me/notification-preferences", { as: TANVIR, body: { changes: [{ event: "leave", channel: "email", enabled: false }] } });
    const r = await json<LeaveRequest>("POST", "/api/v1/leave/requests", { as: FARHAN, body: { typeId: "lvt_casual", start: "2026-12-22", end: "2026-12-22", reason: "Errand." } });
    const mail = (await db().select().from(schema.outbox).all()).filter((o) => o.channel === "email" && JSON.stringify(o.payload).includes("Farhan Mahmud asked for") && !isActivityEmail(o.payload));
    expect(mail.map((m) => m.recipient)).toEqual(["monir@big-matrix.com"]);
    const inApp = await db().select().from(schema.notifications).where(eq(schema.notifications.userId, TANVIR)).all();
    expect(inApp.some((n) => n.payload.link?.includes(r.id))).toBe(true);
  });
});
