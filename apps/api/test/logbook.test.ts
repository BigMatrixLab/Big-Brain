import { schema } from "@big-brain/db";
import { isLate, logWeekFor, parseLogWeekId } from "@big-brain/shared";
import type { LogBookEntry, LogBookTeam, LogBookVersion, LogBookWeek, LogBookWeekSummary } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as logbookSeed } from "../src/modules/logbook/seed";
import { autoFillLogBook } from "../src/modules/logbook/auto-fill";
import { logBookGrid, missingWeeksFor, weekStateFor } from "../src/modules/logbook/service";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

/** The demo data's "now": Wed 18 Nov 2026, 10:30 Dhaka. The week is Sun 15 to Thu 19 Nov. */
const FIXTURE_NOW = Date.parse("2026-11-18T04:30:00Z");
const lines = (...texts: string[]) => texts.map((text, i) => ({ id: `t${i}`, text }));

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(logbookSeed);
});

describe("log book: weeks in Dhaka time", () => {
  it("runs Sunday to Thursday and is late only after Thursday 23:59:59 Dhaka", () => {
    // Sun 15 Nov 00:00 Dhaka is 14 Nov 18:00 UTC.
    expect(logWeekFor("2026-11-14T18:00:00Z").id).toBe("2026-11-15");
    expect(logWeekFor("2026-11-14T17:59:59Z").id).toBe("2026-11-08");
    const week = logWeekFor("2026-11-18T04:30:00Z");
    expect(week.id).toBe("2026-11-15");
    expect(week.end.toISOString()).toBe("2026-11-19T17:59:59.999Z");
    expect(isLate(week, "2026-11-19T17:59:59Z")).toBe(false);
    expect(isLate(week, "2026-11-19T18:00:00Z")).toBe(true);
    // Friday and Saturday belong to the week just ended.
    expect(logWeekFor("2026-11-20T10:00:00Z").id).toBe("2026-11-15");
    expect(parseLogWeekId("2026-11-18")?.id).toBe("2026-11-15");
  });

  it("lists missing weeks oldest first, and none for the CEO", async () => {
    expect((await missingWeeksFor(db(), "usr_misbah", FIXTURE_NOW)).map((w) => w.weekId)).toEqual(["2026-10-25", "2026-11-08"]);
    expect((await missingWeeksFor(db(), "usr_nadia", FIXTURE_NOW)).map((w) => w.weekId)).toEqual(["2026-11-08"]);
    expect(await missingWeeksFor(db(), "usr_farhan", FIXTURE_NOW)).toEqual([]);
    expect(await missingWeeksFor(db(), "usr_monir", FIXTURE_NOW)).toEqual([]);
    // A week ends at Thursday 23:59:59 Dhaka: the same week is not missing until then.
    const thursdayEnd = Date.parse("2026-11-19T17:59:59Z");
    expect((await missingWeeksFor(db(), "usr_imran", thursdayEnd)).map((w) => w.weekId)).toEqual(["2026-11-01", "2026-11-08"]);
    expect((await missingWeeksFor(db(), "usr_imran", thursdayEnd + 2000)).map((w) => w.weekId)).toEqual(["2026-11-01", "2026-11-08", "2026-11-15"]);
  });

  it("reports one person's state for a week", async () => {
    expect(await weekStateFor(db(), "usr_misbah", "2026-11-08", FIXTURE_NOW)).toBe("missing");
    expect(await weekStateFor(db(), "usr_misbah", "2026-11-15", FIXTURE_NOW)).toBe("draft");
    expect(await weekStateFor(db(), "usr_farhan", "2026-11-15", FIXTURE_NOW)).toBe("submitted");
    expect(await weekStateFor(db(), "usr_nadia", "2026-10-18", FIXTURE_NOW)).toBe("late");
    expect(await weekStateFor(db(), "usr_monir", "2026-11-08", FIXTURE_NOW)).toBe("exempt");
  });
});

describe("log book: the Admin grid", () => {
  it("matches the demo data: submitted, late, missing, open and exempt", async () => {
    const grid = await logBookGrid(db(), 10, "all", { nowMs: FIXTURE_NOW });
    expect(grid.weeks).toHaveLength(10);
    expect(grid.currentWeekId).toBe("2026-11-15");
    expect(grid.rows.map((r) => r.person.id)).not.toContain("usr_monir");
    const names = grid.rows.map((r) => r.person.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    const misbah = grid.rows.find((r) => r.person.id === "usr_misbah");
    expect(misbah?.states["2026-11-15"]).toBe("open");
    expect(misbah?.states["2026-11-08"]).toBe("missing");
    expect(misbah?.states["2026-10-25"]).toBe("missing");
    expect(misbah?.states["2026-10-11"]).toBe("late");
    expect(misbah?.states["2026-11-01"]).toBe("submitted");
    expect(misbah?.missingCount).toBe(2);
    expect(misbah?.oldestMissingWeekId).toBe("2026-10-25");
    expect(grid.rows.find((r) => r.person.id === "usr_farhan")?.states["2026-11-15"]).toBe("submitted");
    expect(grid.summary).toEqual({ people: 10, submittedThisWeek: 2, lateThisWeek: 2, peopleMissing: 4, weeksMissing: 6 });
    const lab = await logBookGrid(db(), 6, "lab", { nowMs: FIXTURE_NOW });
    expect(lab.rows.map((r) => r.person.id).sort()).toEqual(["usr_ayesha", "usr_nadia", "usr_rafi", "usr_sadia", "usr_tahmina", "usr_tanvir"]);
  });

  it("is for Admins; a Member is refused", async () => {
    const admin = await json<LogBookTeam>("GET", "/api/v1/logbook/grid?weeks=6", { as: "usr_farhan" });
    expect(admin.weeks).toHaveLength(6);
    expect(admin.rows.length).toBe(10);
    expect((await call("GET", "/api/v1/logbook/grid?weeks=6", { as: "usr_misbah" })).status).toBe(403);
    expect((await call("GET", "/api/v1/logbook/grid?weeks=7", { as: "usr_farhan" })).status).toBe(400);
    expect((await call("GET", "/api/v1/logbook/grid?weeks=6")).status).toBe(401);
  });
});

describe("log book: reading", () => {
  it("lets a person read their own weeks and refuses a Member on someone else's", async () => {
    const weeks = await json<LogBookWeekSummary[]>("GET", "/api/v1/me/logbook?count=3", { as: "usr_misbah" });
    expect(weeks).toHaveLength(3);
    expect(weeks[0]?.weekId).toBe(logWeekFor(Date.now()).id);
    const own = await json<LogBookEntry>("GET", "/api/v1/users/usr_misbah/logbook/2026-11-01", { as: "usr_misbah" });
    expect(own.status).toBe("submitted");
    expect(own.editable).toBe(true);
    expect(own.editCount).toBe(2);
    expect((await call("GET", "/api/v1/users/usr_nadia/logbook/2026-11-01", { as: "usr_misbah" })).status).toBe(403);
    expect((await call("GET", "/api/v1/users/usr_nadia/logbook?count=3", { as: "usr_misbah" })).status).toBe(403);
    expect((await call("GET", "/api/v1/users/usr_nadia/logbook/2026-11-01/history", { as: "usr_misbah" })).status).toBe(403);
    const asAdmin = await json<LogBookEntry>("GET", "/api/v1/users/usr_nadia/logbook/2026-11-01", { as: "usr_farhan" });
    expect(asAdmin.person.id).toBe("usr_nadia");
    expect(asAdmin.editable).toBe(false);
  });

  it("shows the edit history of an entry, oldest first, to the writer and Admins", async () => {
    const versions = await json<LogBookVersion[]>("GET", "/api/v1/me/logbook/2026-11-01/history", { as: "usr_misbah" });
    expect(versions.map((v) => `${v.number}:${v.kind}`)).toEqual(["1:submitted", "2:edited", "3:edited"]);
    expect(versions[0]?.by.id).toBe("usr_misbah");
    expect((await json<LogBookVersion[]>("GET", "/api/v1/users/usr_misbah/logbook/2026-11-01/history", { as: "usr_tanvir" })).length).toBe(3);
  });

  it("treats the CEO as exempt", async () => {
    expect(await json<LogBookWeek[]>("GET", "/api/v1/me/logbook/missing", { as: "usr_monir" })).toEqual([]);
    const entry = await json<LogBookEntry>("GET", "/api/v1/me/logbook/current", { as: "usr_monir" });
    expect(entry.status).toBe("exempt");
    expect(entry.editable).toBe(false);
    expect(await json<LogBookWeekSummary[]>("GET", "/api/v1/me/logbook?count=4", { as: "usr_monir" })).toEqual([]);
    expect((await call("PUT", "/api/v1/me/logbook/current", { as: "usr_monir", body: { lines: lines("x"), submit: false } })).status).toBe(403);
    const grid = await json<LogBookTeam>("GET", "/api/v1/logbook/grid?weeks=10", { as: "usr_tanvir" });
    expect(grid.rows.some((r) => r.person.id === "usr_monir")).toBe(false);
  });

  it("refuses future and invalid weeks", async () => {
    expect((await call("GET", "/api/v1/me/logbook/2099-01-03", { as: "usr_misbah" })).status).toBe(400);
    expect((await call("GET", "/api/v1/me/logbook/not-a-date", { as: "usr_misbah" })).status).toBe(400);
    expect((await call("GET", "/api/v1/me/logbook/2026-06-07", { as: "usr_misbah" })).status).toBe(400); // before the Log Book started
  });

  it("suggests lines from cards moved to Done", async () => {
    const res = await json<{ text: string; cardId: string; projectName: string }[]>("GET", "/api/v1/me/logbook/current/suggestions", { as: "usr_misbah" });
    expect(Array.isArray(res)).toBe(true);
    for (const s of res) expect(s.text).toContain(s.cardId);
  });

  it("follows the card flow: in progress, in review, then approved by whoever moved it to Done", async () => {
    const lead = "usr_rafi";
    const card = await json<{ id: string; ref: string }>("POST", "/api/v1/lists/lane_scriptor_1/cards", {
      as: "usr_misbah",
      body: { boardId: "brd_scriptor", title: "Flow card" },
      status: 201,
    });
    await json("PATCH", `/api/v1/cards/${card.id}`, { as: "usr_misbah", body: { assigneeIds: ["usr_misbah"] } });
    const lines = async () => (await json<{ text: string; cardId: string; status: string }[]>("GET", "/api/v1/me/logbook/current/suggestions", { as: "usr_misbah" })).filter((s) => s.cardId === card.ref);
    const move = (as: string, listId: string) => json("POST", `/api/v1/cards/${card.id}/move`, { as, body: { listId, position: 0 } });

    expect(await lines()).toEqual([expect.objectContaining({ status: "todo", text: `To do: ${card.ref} Flow card (Scriptor)` })]);
    await move("usr_misbah", "lane_scriptor_2");
    expect(await lines()).toEqual([expect.objectContaining({ status: "progress", text: `In progress: ${card.ref} Flow card (Scriptor)` })]);
    await move("usr_misbah", "lane_scriptor_3");
    expect(await lines()).toEqual([expect.objectContaining({ status: "review", text: `Done, waiting for review: ${card.ref} Flow card (Scriptor)` })]);
    await move(lead, "lane_scriptor_4");
    const done = await lines();
    expect(done).toHaveLength(1);
    expect(done[0]?.status).toBe("done");
    expect(done[0]?.text).toMatch(/^Done and approved by Rafi/);
    // Someone not assigned to the card does not get it.
    const other = await json<{ cardId: string }[]>("GET", "/api/v1/me/logbook/current/suggestions", { as: "usr_imran" });
    expect(other.some((s) => s.cardId === card.ref)).toBe(false);
  });
});

describe("log book: writing", () => {
  it("saves a draft, then submits late for a missing week and keeps the late flag", async () => {
    const draft = await json<LogBookEntry>("PUT", "/api/v1/me/logbook/2026-11-08", { as: "usr_imran", body: { lines: lines("  Fixed  the   login ", "", "Wrote tests"), submit: false } });
    expect(draft.status).toBe("missing");
    expect(draft.lines.map((l) => l.text)).toEqual(["Fixed the login", "Wrote tests"]);
    expect(draft.lines[0]?.day).toBeTruthy();
    const submitted = await json<LogBookEntry>("PUT", "/api/v1/me/logbook/2026-11-08", { as: "usr_imran", body: { lines: draft.lines, submit: true } });
    expect(submitted.status).toBe("late");
    expect(submitted.submittedAt).toBeTruthy();
    expect(submitted.editCount).toBe(0);
    const row = await db().select().from(schema.logbookEntries).where(and(eq(schema.logbookEntries.userId, "usr_imran"), eq(schema.logbookEntries.weekStartOn, "2026-11-08"))).get();
    expect(row?.isLate).toBe(true);
    expect((await call("PUT", "/api/v1/me/logbook/2026-11-08", { as: "usr_imran", body: { lines: draft.lines, submit: true } })).status).toBe(409);
    expect((await missingWeeksFor(db(), "usr_imran", Date.now())).map((w) => w.weekId)).not.toContain("2026-11-08");
  });

  it("keeps every edit after submission in the history, merging quick saves", async () => {
    const edited = await json<LogBookEntry>("PUT", "/api/v1/me/logbook/2026-11-08", { as: "usr_imran", body: { lines: lines("Fixed the login", "Wrote tests", "Reviewed a PR"), submit: false } });
    expect(edited.editCount).toBe(1);
    // A second save within 15 minutes is the same version.
    const again = await json<LogBookEntry>("PUT", "/api/v1/me/logbook/2026-11-08", { as: "usr_imran", body: { lines: lines("Fixed the login", "Wrote tests", "Reviewed two PRs"), submit: false } });
    expect(again.editCount).toBe(1);
    const history = await json<LogBookVersion[]>("GET", "/api/v1/me/logbook/2026-11-08/history", { as: "usr_imran" });
    expect(history.map((v) => v.kind)).toEqual(["submitted", "edited"]);
    expect(history[0]?.lines).toEqual(["Fixed the login", "Wrote tests"]);
    expect(history[1]?.lines).toEqual(["Fixed the login", "Wrote tests", "Reviewed two PRs"]);
    expect(history[0]?.afterDeadline).toBe(true);
    expect((await call("PUT", "/api/v1/me/logbook/2026-11-08", { as: "usr_imran", body: { lines: [], submit: false } })).status).toBe(400);
    const rows = await db().select().from(schema.logbookEntryHistory).where(eq(schema.logbookEntryHistory.entryId, edited.id as string)).all();
    expect(rows).toHaveLength(2);
  });

  it("refuses an empty submission and keeps one entry per person and week", async () => {
    expect((await call("PUT", "/api/v1/me/logbook/2026-10-25", { as: "usr_misbah", body: { lines: lines("  "), submit: true } })).status).toBe(400);
    await json("PUT", "/api/v1/me/logbook/2026-10-25", { as: "usr_misbah", body: { lines: lines("One"), submit: false } });
    await json("PUT", "/api/v1/me/logbook/2026-10-25", { as: "usr_misbah", body: { lines: lines("One", "Two"), submit: false } });
    const rows = await db().select().from(schema.logbookEntries).where(and(eq(schema.logbookEntries.userId, "usr_misbah"), eq(schema.logbookEntries.weekStartOn, "2026-10-25"))).all();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.bullets).toHaveLength(2);
    expect(rows[0]?.status).toBe("draft");
  });
});

describe("log book: reminders", () => {
  it("lets only a Superadmin send them, to people with missing weeks", async () => {
    expect((await call("POST", "/api/v1/logbook/reminders", { as: "usr_farhan", body: {} })).status).toBe(403);
    const sent = await json<{ sent: number }>("POST", "/api/v1/logbook/reminders", { as: "usr_tanvir", body: { entity: "solutions" } });
    expect(sent.sent).toBeGreaterThanOrEqual(1);
    const rows = await db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, "usr_misbah"), eq(schema.notifications.kind, "logbook_missing"))).all();
    expect(rows.length).toBeGreaterThanOrEqual(1);
    const none = await json<{ sent: number }>("POST", "/api/v1/logbook/reminders", { as: "usr_tanvir", body: { entity: "lab" } });
    expect(none.sent).toBeGreaterThanOrEqual(0);
  });
});

describe("log book: Thursday auto-fill from cards", () => {
  const THURSDAY = Date.parse("2026-11-19T12:00:00Z");

  it("fills people who wrote nothing, leaves written weeks and the CEO alone, and is safe to run twice", async () => {
    const before = await db().select().from(schema.logbookEntries).where(eq(schema.logbookEntries.weekStartOn, "2026-11-15")).all();
    const submittedBefore = new Map(before.filter((e) => e.submittedAt).map((e) => [e.userId, e.bullets]));
    const first = await autoFillLogBook(db(), THURSDAY);
    const after = await db().select().from(schema.logbookEntries).where(eq(schema.logbookEntries.weekStartOn, "2026-11-15")).all();
    const filled = after.filter((e) => e.autoFilled);
    expect(first.filled).toBe(filled.length);
    for (const e of filled) {
      expect(e.status).toBe("submitted");
      expect(e.isLate).toBe(false);
      expect(submittedBefore.has(e.userId)).toBe(false);
      expect(e.userId).not.toBe("usr_monir");
    }
    for (const [userId, bullets] of submittedBefore) expect(after.find((e) => e.userId === userId)?.bullets).toEqual(bullets);
    expect(first.filled).toBeGreaterThan(0);
    // Imran has cards and wrote nothing: done and review first, then To do; one history row, on time.
    const imran = filled.find((e) => e.userId === "usr_imran");
    expect(imran?.bullets[0]?.text).toMatch(/^Done/);
    expect(imran?.bullets.some((b) => b.text.startsWith("To do: "))).toBe(true);
    const versions = await db().select().from(schema.logbookEntryHistory).where(eq(schema.logbookEntryHistory.entryId, imran?.id as string)).all();
    expect(versions.map((v) => v.kind)).toEqual(["submitted"]);
    // The person sees it as submitted and auto-filled, and can still edit it (kept in the history).
    const mine = await json<LogBookEntry>("GET", "/api/v1/me/logbook/2026-11-15", { as: "usr_imran" });
    expect(mine.autoFilled).toBe(true);
    const edited = await json<LogBookEntry>("PUT", "/api/v1/me/logbook/2026-11-15", { as: "usr_imran", body: { lines: [...mine.lines, { id: "mine", text: "Paired on onboarding" }], submit: false } });
    expect(edited.autoFilled).toBe(true);
    expect(edited.editCount).toBe(1);
    const again = await autoFillLogBook(db(), THURSDAY);
    expect(again.filled).toBe(0);
    expect((await db().select().from(schema.logbookEntries).where(eq(schema.logbookEntries.weekStartOn, "2026-11-15")).all()).length).toBe(after.length);
  });
});
