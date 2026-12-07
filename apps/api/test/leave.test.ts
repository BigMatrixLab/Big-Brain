import { schema } from "@big-brain/db";
import type { LeaveCalendar, LeaveMe, LeavePreview, LeaveRequest, LeaveRequestDetail } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as leaveSeed } from "../src/modules/leave/seed";
import { clock } from "../src/modules/finance/rules";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Leave (testing.md): permissions per level, redaction, balances, rules, decisions, notifications and audit.
// "Today" is the demo clock: Wed 18 Nov 2026. Seeded: Nadia pending (23-24 Nov), Tahmina approved (17-19 Nov),
// Misbah declined (29 Nov), Farhan approved (14-17 Dec, with Victory Day on the 16th).

const TANVIR = "usr_tanvir";
const MONIR = "usr_monir";
const FARHAN = "usr_farhan";
const MISBAH = "usr_misbah";
const NADIA = "usr_nadia";
const AYESHA = "usr_ayesha";
const TAHMINA = "usr_tahmina";

const ask = (as: string, body: Record<string, unknown>, status = 200) => json<LeaveRequest>("POST", "/api/v1/leave/requests", { as, body: { part: "full", reason: "Family matter.", ...body }, status });
const me = (as: string, year = 2026) => json<LeaveMe>("GET", `/api/v1/leave/me?year=${year}`, { as });
const preview = (as: string, typeId: string, start: string, end: string, part = "full") =>
  json<LeavePreview>("GET", `/api/v1/leave/preview?typeId=${typeId}&start=${start}&end=${end}&part=${part}`, { as });
const notices = (userId: string, kind: string) => db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.kind, kind as never))).all();
const audits = (action: string) => db().select().from(schema.auditLog).where(eq(schema.auditLog.action, action)).all();
const balance = (m: LeaveMe, code: string) => m.balances.find((b) => b.type.code === code);

beforeAll(async () => {
  clock.now = () => Date.parse("2026-11-18T04:30:00Z");
  await seedPeople();
  await seedModule(leaveSeed);
});

describe("leave: who can see and do what", () => {
  it("needs a session, and keeps the Superadmin routes from Members and Admins", async () => {
    expect((await call("GET", "/api/v1/leave/me")).status).toBe(401);
    for (const as of [MISBAH, FARHAN]) {
      expect((await call("GET", "/api/v1/leave/requests", { as })).status, as).toBe(403);
      expect((await call("POST", "/api/v1/leave/requests/lvr_nadia_pending/approve", { as, body: {} })).status).toBe(403);
      expect((await call("POST", "/api/v1/leave/requests/lvr_nadia_pending/decline", { as, body: { note: "No" } })).status).toBe(403);
      expect((await call("POST", "/api/v1/leave/records", { as, body: { userId: NADIA, typeId: "lvt_sick", start: "2026-11-09", end: "2026-11-09", reason: "Was ill." } })).status).toBe(403);
      expect((await call("POST", "/api/v1/leave/types", { as, body: { name: "Study", code: "study", yearlyHalfDays: 4, counts: "working_days", needsEligibility: false, requiresNoteOverDays: null } })).status).toBe(403);
      expect((await call("PATCH", "/api/v1/leave/types/lvt_casual", { as, body: { name: "Casual days" } })).status).toBe(403);
      expect((await call("POST", "/api/v1/leave/holidays", { as, body: { day: "2026-12-01", name: "Sample" } })).status).toBe(403);
      expect((await call("DELETE", "/api/v1/leave/holidays/hol_20261216", { as })).status).toBe(403);
      expect((await call("POST", "/api/v1/leave/adjustments", { as, body: { userId: NADIA, typeId: "lvt_casual", year: 2026, halfDays: 2, note: "Extra day" } })).status).toBe(403);
      expect((await call("PUT", "/api/v1/leave/eligibility", { as, body: { userId: NADIA, typeId: "lvt_maternity", eligible: true } })).status).toBe(403);
      expect((await call("GET", `/api/v1/leave/people/${NADIA}`, { as })).status).toBe(403);
    }
    const all = await json<LeaveRequest[]>("GET", "/api/v1/leave/requests", { as: TANVIR });
    expect(all.map((r) => r.id).sort()).toEqual(["lvr_farhan_next_month", "lvr_misbah_declined", "lvr_nadia_pending", "lvr_tahmina_this_week"]);
    expect(all[0]?.id).toBe("lvr_nadia_pending");
    expect(all[0]?.status).toBe("pending");
    expect((await json<LeaveRequest[]>("GET", "/api/v1/leave/requests?status=declined", { as: MONIR })).map((r) => r.id)).toEqual(["lvr_misbah_declined"]);
  });

  it("shows Members and Admins only 'On leave' on the calendar, and Superadmins the type, reason and pending", async () => {
    for (const as of [MISBAH, FARHAN]) {
      const cal = await json<LeaveCalendar>("GET", "/api/v1/leave/calendar?from=2026-11-15&to=2026-12-31", { as });
      const names = cal.entries.map((e) => e.id).sort();
      expect(names, as).toEqual(["lvr_farhan_next_month", "lvr_tahmina_this_week"]);
      for (const e of cal.entries.filter((x) => x.person.id !== as)) {
        expect(e.redacted).toBe(true);
        expect(e).not.toHaveProperty("reason");
        expect(e).not.toHaveProperty("type");
        expect(e.status).toBe("approved");
      }
      expect(cal.holidays.map((h) => h.day)).toContain("2026-12-16");
    }
    const own = await json<LeaveCalendar>("GET", "/api/v1/leave/calendar?from=2026-11-15&to=2026-12-31", { as: TAHMINA });
    expect(own.entries.find((e) => e.id === "lvr_tahmina_this_week")).toMatchObject({ redacted: false, type: { code: "annual" }, reason: "Short trip home." });
    const admin = await json<LeaveCalendar>("GET", "/api/v1/leave/calendar?from=2026-11-15&to=2026-12-31", { as: TANVIR });
    expect(admin.entries.map((e) => e.id).sort()).toEqual(["lvr_farhan_next_month", "lvr_nadia_pending", "lvr_tahmina_this_week"]);
    expect(admin.entries.find((e) => e.id === "lvr_nadia_pending")).toMatchObject({ redacted: false, status: "pending", type: { code: "casual" } });
    const lab = await json<LeaveCalendar>("GET", "/api/v1/leave/calendar?from=2026-11-15&to=2026-12-31&entity=lab", { as: TANVIR });
    expect(lab.entries.map((e) => e.person.id).sort()).toEqual([NADIA, TAHMINA]);
    expect((await call("GET", "/api/v1/leave/calendar?from=2026-01-01&to=2026-12-31", { as: TANVIR })).status).toBe(400);
  });

  it("keeps other people's requests, reasons and attachments to the person and Superadmins", async () => {
    for (const as of [MISBAH, FARHAN]) expect((await call("GET", "/api/v1/leave/requests/lvr_nadia_pending", { as })).status).toBe(404);
    const own = await json<LeaveRequestDetail>("GET", "/api/v1/leave/requests/lvr_nadia_pending", { as: NADIA });
    expect(own.request.reason).toBe("Family wedding out of town.");
    expect(own.overlapping).toEqual([]);
    const sheet = await json<LeaveRequestDetail>("GET", "/api/v1/leave/requests/lvr_nadia_pending", { as: TANVIR });
    expect(sheet.balances.map((b) => b.type.code)).toEqual(["casual", "sick", "annual", "maternity", "unpaid"]);
    expect(sheet.history.map((h) => h.action)).toEqual(["requested"]);
    // Their own list holds only their own requests.
    expect((await me(MISBAH)).requests.map((r) => r.id)).toEqual(["lvr_misbah_declined"]);
  });
});

describe("leave: balances and the form preview", () => {
  it("computes balance = yearly days + adjustments - approved, with pending apart", async () => {
    const farhan = await me(FARHAN);
    expect(balance(farhan, "annual")).toMatchObject({ yearlyHalfDays: 30, usedHalfDays: 6, pendingHalfDays: 0, leftHalfDays: 24 });
    expect(balance(farhan, "casual")).toMatchObject({ yearlyHalfDays: 20, leftHalfDays: 20 });
    expect(balance(farhan, "unpaid")).toMatchObject({ yearlyHalfDays: null, leftHalfDays: null });
    expect(balance(farhan, "maternity")).toBeUndefined();
    expect(balance(await me(NADIA), "casual")).toMatchObject({ usedHalfDays: 0, pendingHalfDays: 4, leftHalfDays: 20 });
    // Next year starts fresh.
    expect(balance(await me(FARHAN, 2027), "annual")).toMatchObject({ usedHalfDays: 0, leftHalfDays: 30 });
  });

  it("previews the days a request uses and the balance after, leaving out weekends and holidays", async () => {
    expect(await preview(MISBAH, "lvt_casual", "2026-11-22", "2026-11-26")).toMatchObject({ halfDays: 10, leftHalfDays: 20, afterHalfDays: 10, overBalance: false, problem: null });
    // Mon 14 to Thu 17 Dec: Victory Day on the 16th is not counted.
    expect(await preview(MISBAH, "lvt_annual", "2026-12-14", "2026-12-17")).toMatchObject({ halfDays: 6, afterHalfDays: 24 });
    expect(await preview(MISBAH, "lvt_casual", "2026-11-18", "2026-11-18", "pm")).toMatchObject({ halfDays: 1 });
    const weekend = await preview(MISBAH, "lvt_casual", "2026-11-20", "2026-11-21");
    expect(weekend.problem).toMatch(/weekend or holidays/);
    expect((await preview(MISBAH, "lvt_casual", "2026-11-10", "2026-11-11")).problem).toMatch(/from today/);
  });

  it("refuses a request over the balance except Unpaid, and says how many days are left", async () => {
    const over = await preview(MISBAH, "lvt_casual", "2026-11-22", "2026-12-10");
    expect(over).toMatchObject({ halfDays: 30, overBalance: true });
    expect(over.problem).toBe("You have 10 days of casual leave left and this asks for 15 days. Ask for fewer days or pick Unpaid.");
    const res = await call("POST", "/api/v1/leave/requests", { as: MISBAH, body: { typeId: "lvt_casual", start: "2026-11-22", end: "2026-12-10", reason: "Long trip." } });
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { message: string } }).error.message).toMatch(/10 days of casual leave left/);
    const unpaid = await ask(MISBAH, { typeId: "lvt_unpaid", start: "2026-11-22", end: "2026-12-10", reason: "Long trip." });
    expect(unpaid).toMatchObject({ status: "pending", halfDays: 30 });
    await json("POST", `/api/v1/leave/requests/${unpaid.id}/withdraw`, { as: MISBAH });
  });
});

describe("leave: asking, withdrawing and cancelling", () => {
  it("creates a pending request, tells the Superadmins and writes history", async () => {
    const r = await ask(MISBAH, { typeId: "lvt_casual", start: "2026-12-06", end: "2026-12-07", reason: "Moving house." });
    expect(r).toMatchObject({ status: "pending", halfDays: 4, canWithdraw: true, canCancel: false, person: { id: MISBAH }, reason: "Moving house." });
    for (const id of [TANVIR, MONIR]) {
      const n = (await notices(id, "leave_requested")).find((x) => x.payload.link?.includes(r.id));
      expect(n?.payload.title).toBe("Misbah Khan asked for 2 days of casual leave, Sun 6 Dec to Mon 7 Dec");
      expect(n?.payload.link).toBe(`/approvals/?tab=leave&request=${r.id}`);
    }
    expect(await notices(MISBAH, "leave_requested")).toHaveLength(0);
    const out = await db().select().from(schema.outbox).all();
    expect(out.some((o) => o.channel === "email" && o.recipient === "tanvir@big-matrix.com")).toBe(true);
    expect(out.some((o) => o.channel === "push" && o.recipient === MONIR)).toBe(true);
    const history = await db().select().from(schema.leaveRequestHistory).where(eq(schema.leaveRequestHistory.requestId, r.id)).all();
    expect(history.map((h) => h.action)).toEqual(["requested"]);
    expect(balance(await me(MISBAH), "casual")).toMatchObject({ pendingHalfDays: 4, usedHalfDays: 0, leftHalfDays: 20 });
  });

  it("refuses overlapping days, bad input and a half day on a range", async () => {
    const dup = await call("POST", "/api/v1/leave/requests", { as: MISBAH, body: { typeId: "lvt_sick", start: "2026-12-07", end: "2026-12-08", reason: "Unwell." } });
    expect(dup.status).toBe(400);
    expect(((await dup.json()) as { error: { message: string } }).error.message).toMatch(/already have leave on these days/);
    const bad = [
      { typeId: "lvt_casual", start: "2026-12-20", end: "2026-12-20", reason: "ab" },
      { typeId: "lvt_casual", start: "2026-12-21", end: "2026-12-20", reason: "Backwards." },
      { typeId: "lvt_casual", start: "2026-12-20", end: "2026-12-21", part: "am", reason: "Half over two days." },
      { typeId: "lvt_nope", start: "2026-12-20", end: "2026-12-20", reason: "Unknown type." },
      { typeId: "lvt_maternity", start: "2026-12-20", end: "2026-12-20", reason: "Not enabled for me." },
    ];
    for (const body of bad) expect((await call("POST", "/api/v1/leave/requests", { as: MISBAH, body })).status, JSON.stringify(body)).toBe(400);
  });

  it("books a morning half day as 0.5 day and refuses the afternoon of the same day", async () => {
    const r = await ask(AYESHA, { typeId: "lvt_casual", start: "2026-11-29", end: "2026-11-29", part: "am", reason: "Clinic visit." });
    expect(r).toMatchObject({ halfDays: 1, part: "am" });
    expect((await call("POST", "/api/v1/leave/requests", { as: AYESHA, body: { typeId: "lvt_casual", start: "2026-11-29", end: "2026-11-29", part: "pm", reason: "Another." } })).status).toBe(400);
  });

  it("lets the person withdraw a pending request (and nobody else, and not twice)", async () => {
    const r = await ask(AYESHA, { typeId: "lvt_casual", start: "2026-12-13", end: "2026-12-13", reason: "Errand." });
    expect((await call("POST", `/api/v1/leave/requests/${r.id}/withdraw`, { as: MISBAH })).status).toBe(404);
    expect(await json<LeaveRequest>("POST", `/api/v1/leave/requests/${r.id}/withdraw`, { as: AYESHA })).toMatchObject({ status: "withdrawn", canWithdraw: false });
    expect((await call("POST", `/api/v1/leave/requests/${r.id}/withdraw`, { as: AYESHA })).status).toBe(409);
    expect((await call("POST", `/api/v1/leave/requests/${r.id}/approve`, { as: TANVIR, body: {} })).status).toBe(409);
    // The days are free again.
    expect(await ask(AYESHA, { typeId: "lvt_casual", start: "2026-12-13", end: "2026-12-13", reason: "Errand, again." })).toMatchObject({ status: "pending" });
  });

  it("lets the person cancel approved leave before it starts, and only a Superadmin once it has started", async () => {
    expect((await call("POST", "/api/v1/leave/requests/lvr_tahmina_this_week/cancel", { as: TAHMINA, body: {} })).status).toBe(403);
    expect((await call("POST", "/api/v1/leave/requests/lvr_tahmina_this_week/cancel", { as: MISBAH, body: {} })).status).toBe(404);
    expect((await call("POST", "/api/v1/leave/requests/lvr_nadia_pending/cancel", { as: NADIA, body: {} })).status).toBe(409);
    const done = await json<LeaveRequest>("POST", "/api/v1/leave/requests/lvr_farhan_next_month/cancel", { as: FARHAN, body: {} });
    expect(done.status).toBe("cancelled");
    // The days go back to the balance; a person's own early cancel is not an audited Superadmin action.
    expect(balance(await me(FARHAN), "annual")).toMatchObject({ usedHalfDays: 0, leftHalfDays: 30 });
    expect(await audits("leave.cancelled")).toHaveLength(0);
    expect((await notices(TANVIR, "leave_cancelled"))[0]?.payload.title).toMatch(/^Farhan Mahmud cancelled their 3 days of annual leave/);
    const late = await json<LeaveRequest>("POST", "/api/v1/leave/requests/lvr_tahmina_this_week/cancel", { as: TANVIR, body: { note: "Needed for the audit week." } });
    expect(late).toMatchObject({ status: "cancelled", decisionNote: "Needed for the audit week." });
    expect(await audits("leave.cancelled")).toHaveLength(1);
    expect((await notices(TAHMINA, "leave_cancelled"))[0]?.payload.body).toBe("Needed for the audit week.");
    expect(balance(await me(TAHMINA), "annual")).toMatchObject({ usedHalfDays: 0 });
  });
});

describe("leave: deciding", () => {
  it("approves, tells the person and audits it, once", async () => {
    expect((await call("POST", "/api/v1/leave/requests/lvr_nadia_pending/approve", { as: FARHAN, body: {} })).status).toBe(403);
    const done = await json<LeaveRequest>("POST", "/api/v1/leave/requests/lvr_nadia_pending/approve", { as: TANVIR, body: {} });
    expect(done).toMatchObject({ status: "approved", decidedBy: { id: TANVIR }, selfApproved: false });
    expect((await notices(NADIA, "leave_decided"))[0]?.payload.title).toBe("Tanvir Hasan approved your 2 days of casual leave, Mon 23 Nov to Tue 24 Nov");
    expect(balance(await me(NADIA), "casual")).toMatchObject({ usedHalfDays: 4, pendingHalfDays: 0, leftHalfDays: 16 });
    const [a] = await audits("leave.approved");
    expect(a).toMatchObject({ actorId: TANVIR, targetId: "lvr_nadia_pending", targetType: "leave" });
    expect((await call("POST", "/api/v1/leave/requests/lvr_nadia_pending/approve", { as: MONIR, body: {} })).status).toBe(409);
  });

  it("declines only with a reason, tells the person and audits it", async () => {
    const r = await ask(MISBAH, { typeId: "lvt_sick", start: "2026-12-20", end: "2026-12-20", reason: "Check-up." });
    expect((await call("POST", `/api/v1/leave/requests/${r.id}/decline`, { as: TANVIR, body: {} })).status).toBe(400);
    expect((await call("POST", `/api/v1/leave/requests/${r.id}/decline`, { as: TANVIR, body: { note: "ok" } })).status).toBe(400);
    const done = await json<LeaveRequest>("POST", `/api/v1/leave/requests/${r.id}/decline`, { as: TANVIR, body: { note: "Release week, please move it." } });
    expect(done).toMatchObject({ status: "declined", decisionNote: "Release week, please move it." });
    expect((await notices(MISBAH, "leave_decided")).find((n) => n.payload.title.includes("declined"))?.payload.body).toBe("Release week, please move it.");
    expect(await audits("leave.declined")).toHaveLength(1);
    expect(balance(await me(MISBAH), "sick")).toMatchObject({ usedHalfDays: 0, pendingHalfDays: 0 });
  });

  it("does not let a Superadmin approve their own request unless they are the only Superadmin", async () => {
    const r = await ask(TANVIR, { typeId: "lvt_casual", start: "2026-12-01", end: "2026-12-01", reason: "Personal." });
    expect((await call("POST", `/api/v1/leave/requests/${r.id}/approve`, { as: TANVIR, body: {} })).status).toBe(403);
    expect((await call("POST", `/api/v1/leave/requests/${r.id}/decline`, { as: TANVIR, body: { note: "No way" } })).status).toBe(403);
    expect(await json<LeaveRequest>("POST", `/api/v1/leave/requests/${r.id}/approve`, { as: MONIR, body: {} })).toMatchObject({ status: "approved", selfApproved: false });

    const alone = await ask(TANVIR, { typeId: "lvt_casual", start: "2026-12-02", end: "2026-12-02", reason: "Personal again." });
    await db().update(schema.users).set({ status: "deactivated" }).where(eq(schema.users.id, MONIR));
    try {
      expect(await json<LeaveRequest>("POST", `/api/v1/leave/requests/${alone.id}/approve`, { as: TANVIR, body: {} })).toMatchObject({ status: "approved", selfApproved: true });
    } finally {
      await db().update(schema.users).set({ status: "active" }).where(eq(schema.users.id, MONIR));
    }
    const rows = await audits("leave.approved");
    expect(rows.find((x) => x.targetId === alone.id)?.metadata).toEqual({ selfApproved: true });
    expect(rows.find((x) => x.targetId === alone.id)?.details).toMatch(/the only Superadmin/);
  });

  it("checks the balance again when approving", async () => {
    const a = await ask(AYESHA, { typeId: "lvt_casual", start: "2027-01-03", end: "2027-01-14", reason: "Fieldwork." });
    const b = await ask(AYESHA, { typeId: "lvt_casual", start: "2027-01-17", end: "2027-01-18", reason: "Conference." });
    expect(a.halfDays).toBe(20);
    expect(await json<LeaveRequest>("POST", `/api/v1/leave/requests/${a.id}/approve`, { as: TANVIR, body: {} })).toMatchObject({ status: "approved" });
    const res = await call("POST", `/api/v1/leave/requests/${b.id}/approve`, { as: TANVIR, body: {} });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { message: string } }).error.message).toMatch(/Ayesha Rahman has 0 days of casual leave left/);
  });

  it("records leave for someone at once, audited, and refuses recording your own", async () => {
    const body = { userId: MISBAH, typeId: "lvt_sick", start: "2026-11-09", end: "2026-11-10", reason: "Was ill, told by phone." };
    expect((await call("POST", "/api/v1/leave/records", { as: FARHAN, body })).status).toBe(403);
    const r = await json<LeaveRequest>("POST", "/api/v1/leave/records", { as: TANVIR, body });
    expect(r).toMatchObject({ status: "approved", halfDays: 4, recordedBy: { id: TANVIR }, person: { id: MISBAH } });
    expect(balance(await me(MISBAH), "sick")).toMatchObject({ usedHalfDays: 4, leftHalfDays: 24 });
    expect((await audits("leave.recorded"))[0]).toMatchObject({ actorId: TANVIR, targetId: r.id });
    expect((await notices(MISBAH, "leave_decided")).some((n) => n.payload.title.includes("recorded"))).toBe(true);
    expect((await call("POST", "/api/v1/leave/records", { as: TANVIR, body: { ...body, userId: TANVIR, start: "2026-11-01", end: "2026-11-01" } })).status).toBe(400);
    expect((await call("POST", "/api/v1/leave/records", { as: TANVIR, body: { ...body, userId: "usr_nobody" } })).status).toBe(400);
    // A recorded day cannot be recorded twice.
    expect((await call("POST", "/api/v1/leave/records", { as: TANVIR, body })).status).toBe(400);
  });

  it("splits a request that crosses 31 December across the two years", async () => {
    const r = await ask(MISBAH, { typeId: "lvt_annual", start: "2026-12-30", end: "2027-01-03", reason: "New year trip." });
    expect(r.halfDays).toBe(6);
    expect(balance(await me(MISBAH, 2026), "annual")).toMatchObject({ pendingHalfDays: 4 });
    expect(balance(await me(MISBAH, 2027), "annual")).toMatchObject({ pendingHalfDays: 2 });
  });
});

describe("leave: attachments", () => {
  const file = async (id: string, uploadedBy: string) => {
    await db().insert(schema.files).values({ id, r2Key: `leave/${id}`, filename: "note.pdf", contentType: "application/pdf", sizeBytes: 1200, ownerModule: "leave", uploadedBy, createdAt: Date.now(), confirmedAt: Date.now() });
  };

  it("lets the person and Superadmins open it, audits a Superadmin, and hides it from everyone else", async () => {
    await file("fil_note_nadia", NADIA);
    await file("fil_note_other", AYESHA);
    expect((await call("POST", "/api/v1/leave/requests", { as: NADIA, body: { typeId: "lvt_sick", start: "2026-12-27", end: "2026-12-27", reason: "Fever.", attachmentFileId: "fil_note_other" } })).status).toBe(400);
    const r = await ask(NADIA, { typeId: "lvt_sick", start: "2026-12-27", end: "2026-12-27", reason: "Fever.", attachmentFileId: "fil_note_nadia" });
    expect(r.attachment).toMatchObject({ fileId: "fil_note_nadia", name: "note.pdf", sizeBytes: 1200 });
    expect((await call("GET", "/api/v1/files/fil_note_nadia/url", { as: NADIA })).status).toBe(200);
    expect(await audits("leave.attachment_viewed")).toHaveLength(0);
    for (const as of [MISBAH, FARHAN]) expect((await call("GET", "/api/v1/files/fil_note_nadia/url", { as })).status, as).toBe(404);
    expect((await call("GET", "/api/v1/files/fil_note_nadia/url", { as: TANVIR })).status).toBe(200);
    expect((await audits("leave.attachment_viewed"))[0]).toMatchObject({ actorId: TANVIR, targetId: r.id });
  });
});
