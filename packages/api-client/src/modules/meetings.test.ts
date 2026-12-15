import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { MeetingInput, MeetingRecurrence } from "@big-brain/types";
import { createApiClient } from "../client";
import { ApiError } from "../errors";
import { FIXTURE_NOW, hoursFromNow } from "../mock/fixtures";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import {
  addDays,
  dhakaWeekBounds,
  expandOccurrences,
  findConflicts,
  occurrenceOn,
  overlaps,
  recurrenceProblem,
  resetMockMeetings,
  setMockMeetingsClock,
} from "./meetings";

const api = createApiClient({ mode: "mock" });

function as(viewerId: string) {
  setMockSettings({ viewerId });
}

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error("Expected the call to fail");
}

function draft(overrides: Partial<MeetingInput> = {}): MeetingInput {
  return {
    title: "Scriptor planning",
    start: hoursFromNow(48),
    end: hoursFromNow(49),
    kind: "online",
    link: "https://meet.google.com/abc-defg-hij",
    projectId: "prj_scriptor",
    inviteeIds: ["usr_misbah", "usr_imran"],
    agenda: "Pick the next cards.",
    ...overrides,
  };
}

const rule = (r: Partial<MeetingRecurrence> & Pick<MeetingRecurrence, "frequency">): MeetingRecurrence => ({ interval: 1, until: null, count: null, ...r });

beforeEach(() => {
  resetMockMeetings();
  setMockMeetingsClock(FIXTURE_NOW);
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_misbah" });
});
afterEach(() => {
  resetMockSettings();
  setMockMeetingsClock(null);
});

describe("pure helpers", () => {
  it("treats touching meetings as free", () => {
    expect(overlaps("2026-11-18T05:00:00Z", "2026-11-18T06:00:00Z", "2026-11-18T06:00:00Z", "2026-11-18T07:00:00Z")).toBe(false);
    expect(overlaps("2026-11-18T05:00:00Z", "2026-11-18T06:00:00Z", "2026-11-18T05:59:00Z", "2026-11-18T07:00:00Z")).toBe(true);
  });

  it("finds each busy invitee once per clashing meeting, skipping the excluded one", () => {
    const slots = [
      { meetingId: "a", start: "2026-11-18T05:00:00Z", end: "2026-11-18T06:00:00Z", personIds: ["p1", "p2"] },
      { meetingId: "b", start: "2026-11-18T04:00:00Z", end: "2026-11-18T05:30:00Z", personIds: ["p2", "p3"] },
    ];
    const found = findConflicts(slots, { personIds: ["p1", "p2"], start: "2026-11-18T05:15:00Z", end: "2026-11-18T05:45:00Z" });
    expect(found.map((c) => `${c.slot.meetingId}:${c.personId}`)).toEqual(["b:p2", "a:p1", "a:p2"]);
    expect(findConflicts(slots, { personIds: ["p1"], start: "2026-11-18T05:00:00Z", end: "2026-11-18T06:00:00Z", excludeMeetingId: "a" })).toEqual([]);
  });

  it("gives the Dhaka week from Sunday 00:00", () => {
    const week = dhakaWeekBounds(FIXTURE_NOW);
    expect(week.start.toISOString()).toBe("2026-11-14T18:00:00.000Z");
    expect(week.end.toISOString()).toBe("2026-11-21T18:00:00.000Z");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("expanding repeating meetings", () => {
  const all = { from: "2026-01-01T00:00:00Z", to: "2028-01-01T00:00:00Z" };

  it("keeps the Dhaka wall-clock time, also before 06:00 when the UTC day differs", () => {
    // Wed 18 Nov 05:30 Dhaka is Tue 17 Nov 23:30 UTC.
    const first = { start: "2026-11-17T23:30:00Z", end: "2026-11-18T00:00:00Z" };
    const list = expandOccurrences(rule({ frequency: "weekly", count: 3 }), first, all);
    expect(list.map((o) => o.date)).toEqual(["2026-11-18", "2026-11-25", "2026-12-02"]);
    expect(list.map((o) => o.start)).toEqual(["2026-11-17T23:30:00.000Z", "2026-11-24T23:30:00.000Z", "2026-12-01T23:30:00.000Z"]);
    expect(list[2]!.end).toBe("2026-12-02T00:00:00.000Z");
  });

  it("repeats every N days or weeks and stops at the end date, inclusive", () => {
    const first = { start: "2026-11-08T04:00:00Z", end: "2026-11-08T05:00:00Z" }; // Sun 8 Nov 10:00
    const fortnightly = expandOccurrences(rule({ frequency: "weekly", interval: 2, until: "2026-12-20" }), first, all);
    expect(fortnightly.map((o) => o.date)).toEqual(["2026-11-08", "2026-11-22", "2026-12-06", "2026-12-20"]);
    const every3 = expandOccurrences(rule({ frequency: "daily", interval: 3, count: 4 }), first, all);
    expect(every3.map((o) => o.date)).toEqual(["2026-11-08", "2026-11-11", "2026-11-14", "2026-11-17"]);
  });

  it("puts monthly meetings on the last day of shorter months, then back on the original day", () => {
    const first = { start: "2027-01-31T04:00:00Z", end: "2027-01-31T05:00:00Z" };
    const list = expandOccurrences(rule({ frequency: "monthly", count: 4 }), first, { from: "2027-01-01T00:00:00Z", to: "2028-01-01T00:00:00Z" });
    expect(list.map((o) => o.date)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]);
    const leap = expandOccurrences(rule({ frequency: "monthly", interval: 12, count: 2 }), { start: "2028-02-29T04:00:00Z", end: "2028-02-29T05:00:00Z" }, { from: "2028-01-01T00:00:00Z", to: "2030-01-01T00:00:00Z" });
    expect(leap.map((o) => o.date)).toEqual(["2028-02-29", "2029-02-28"]);
  });

  it("returns only occurrences in the window, with their index in the series", () => {
    const first = { start: "2026-11-04T10:00:00Z", end: "2026-11-04T10:30:00Z" };
    const list = expandOccurrences(rule({ frequency: "weekly" }), first, { from: "2026-11-18T00:00:00Z", to: "2026-12-01T00:00:00Z" });
    expect(list.map((o) => [o.date, o.index])).toEqual([["2026-11-18", 2], ["2026-11-25", 3]]);
    expect(occurrenceOn(rule({ frequency: "weekly" }), first, "2026-11-25")?.index).toBe(3);
    expect(occurrenceOn(rule({ frequency: "weekly" }), first, "2026-11-26")).toBeNull();
  });

  it("explains a bad rule", () => {
    expect(recurrenceProblem(rule({ frequency: "weekly", interval: 0 }), "2026-11-18")).toBe("Repeat every 1 to 52 days, weeks or months.");
    expect(recurrenceProblem(rule({ frequency: "weekly", until: "2026-11-18" }), "2026-11-18")).toBe("Choose an end date after the first meeting.");
    expect(recurrenceProblem(rule({ frequency: "weekly", count: 1 }), "2026-11-18")).toBe("Repeat 2 to 200 times.");
    expect(recurrenceProblem(rule({ frequency: "monthly", count: 6 }), "2026-11-18")).toBeUndefined();
  });
});

describe("meetings list (mock)", () => {
  it("shows a Member only the meetings they are invited to", async () => {
    const upcoming = await api.meetings.list();
    expect(upcoming.length).toBeGreaterThan(3);
    expect(upcoming.every((m) => m.isInvited)).toBe(true);
    expect(upcoming.some((m) => m.project?.id === "prj_monsoon")).toBe(false);
  });

  it("splits upcoming (soonest first) from past (latest first)", async () => {
    const upcoming = await api.meetings.list({ range: "upcoming" });
    const past = await api.meetings.list({ range: "past" });
    expect(upcoming.every((m) => Date.parse(m.end) > Date.parse(FIXTURE_NOW))).toBe(true);
    expect(past.every((m) => Date.parse(m.end) <= Date.parse(FIXTURE_NOW))).toBe(true);
    expect(upcoming.map((m) => m.start)).toEqual(upcoming.map((m) => m.start).sort());
    expect(past.map((m) => m.start)).toEqual(past.map((m) => m.start).sort().reverse());
  });

  it("expands repeating meetings into occurrences for the next 8 weeks", async () => {
    const upcoming = await api.meetings.list();
    const syncs = upcoming.filter((m) => m.series?.id === "mtg_sync");
    expect(syncs.map((m) => m.id).slice(0, 3)).toEqual(["mtg_sync__2026-11-18", "mtg_sync__2026-11-25", "mtg_sync__2026-12-02"]);
    expect(syncs).toHaveLength(8); // 18 Nov to 6 Jan; 13 Jan is past the window
    expect(syncs[0]!.series?.recurrence).toEqual({ frequency: "weekly", interval: 1, until: null, count: null });
    const checkins = upcoming.filter((m) => m.series?.id === "mtg_ledger_checkin");
    expect(checkins.at(-1)!.id).toBe("mtg_ledger_checkin__2026-12-23"); // ends on its until day
  });

  it("returns a day's meetings, occurrences included", async () => {
    const today = await api.meetings.list({ from: "2026-11-17T18:00:00Z", to: "2026-11-18T18:00:00Z" });
    expect(today.map((m) => m.id)).toEqual(["mtg_scr_standup_1118", "mtg_sync__2026-11-18", "mtg_ledger_checkin__2026-11-18"]);
  });

  it("lets project members see every meeting of their project, and refuses others", async () => {
    as("usr_karim");
    expect((await api.meetings.list({ projectId: "prj_scriptor", range: "past" })).length).toBeGreaterThan(0);
    as("usr_nadia");
    expect((await errorOf(api.meetings.list({ projectId: "prj_scriptor" }))).code).toBe("forbidden");
    as("usr_farhan");
    await expect(api.meetings.list({ projectId: "prj_monsoon" })).resolves.not.toHaveLength(0);
  });

  it("filters by entity for Admins, keeping meetings for both entities", async () => {
    as("usr_tanvir");
    const lab = await api.meetings.list({ entity: "lab", range: "upcoming" });
    expect(lab.every((m) => m.entityId === "lab" || m.entityId === null)).toBe(true);
    expect(lab.some((m) => m.series?.id === "mtg_townhall")).toBe(true);
  });

  it("is empty in the empty scenario and fails in the error scenario", async () => {
    setMockSettings({ scenario: "empty" });
    await expect(api.meetings.list()).resolves.toEqual([]);
    setMockSettings({ scenario: "error" });
    expect((await errorOf(api.meetings.list())).code).toBe("server_error");
  });
});

describe("meeting detail access (mock)", () => {
  it("lets invitees read but not edit the notes", async () => {
    const m = await api.meetings.get("mtg_sync__2026-11-18");
    expect(m.isInvited).toBe(true);
    expect(m.permissions).toEqual({ canEdit: false, canCancel: false, canEditNotes: false, canManageActionItems: false, canRecordAttendance: false, canMakeCards: expect.any(Boolean) });
    expect((await errorOf(api.meetings.saveNotes(m.id, "x"))).code).toBe("forbidden");
  });

  it("opens the next occurrence for a series id", async () => {
    expect((await api.meetings.get("mtg_sync")).id).toBe("mtg_sync__2026-11-18");
    setMockMeetingsClock("2026-11-18T07:00:00Z"); // 13:00, after today's sync
    expect((await api.meetings.get("mtg_sync")).id).toBe("mtg_sync__2026-11-25");
    expect((await errorOf(api.meetings.get("mtg_sync__2026-11-19"))).code).toBe("not_found");
  });

  it("refuses people outside the meeting and its project", async () => {
    as("usr_nadia");
    expect((await errorOf(api.meetings.get("mtg_sync"))).code).toBe("forbidden");
    expect((await errorOf(api.meetings.get("mtg_nope"))).code).toBe("not_found");
  });

  it("lets a project member who is not invited read a project meeting", async () => {
    as("usr_tahmina");
    const m = await api.meetings.get("mtg_monsoon_call");
    expect(m.id).toBe("mtg_monsoon_call__2026-11-18");
    expect(m.isInvited).toBe(false);
    expect((await api.meetings.list()).some((x) => x.series?.id === "mtg_monsoon_call")).toBe(false);
    expect((await api.meetings.list({ projectId: "prj_monsoon" })).some((x) => x.id === m.id)).toBe(true);
  });

  it("gives the organiser, the project Lead and Admins edit, cancel and notes rights", async () => {
    as("usr_farhan");
    expect((await api.meetings.get("mtg_sync")).permissions).toMatchObject({ canCancel: true, canEditNotes: true });
    as("usr_rafi"); // Admin
    expect((await api.meetings.get("mtg_sync")).permissions.canEdit).toBe(true);
    as("usr_ayesha"); // Lead of Monsoon, organiser of the weekly call
    expect((await api.meetings.get("mtg_monsoon_call")).permissions.canEditNotes).toBe(true);
  });

  it("keeps notes and attendance on a stored past occurrence", async () => {
    as("usr_nadia");
    const past = await api.meetings.get("mtg_monsoon_call__2026-11-11");
    expect(past.hasNotes).toBe(true);
    expect(past.invitees.every((i) => i.attended)).toBe(true);
  });
});

describe("creating meetings (mock)", () => {
  it("lets an Admin create a meeting for a project, and refuses a project Lead", async () => {
    as("usr_ayesha");
    await expect(api.meetings.create(draft({ projectId: "prj_monsoon", inviteeIds: ["usr_nadia"] }))).rejects.toMatchObject({ status: 403 });
    as("usr_farhan");
    const m = await api.meetings.create(draft({ projectId: "prj_monsoon", inviteeIds: ["usr_nadia", "usr_tahmina"] }));
    expect(m.organizer.id).toBe("usr_farhan");
    expect(m.invitees.map((i) => i.person.id)).toEqual(["usr_nadia", "usr_tahmina"]);
    expect(m.series).toBeNull();
    as("usr_nadia");
    expect((await api.meetings.list()).some((x) => x.id === m.id)).toBe(true);
  });

  it("creates a repeating meeting and opens its first occurrence", async () => {
    as("usr_farhan");
    const m = await api.meetings.create(draft({ recurrence: rule({ frequency: "weekly", count: 4 }) }));
    expect(m.series?.recurrence.count).toBe(4);
    expect(m.id).toMatch(/__2026-11-20$/);
    const mine = (await api.meetings.list()).filter((x) => x.series?.id === m.series?.id);
    expect(mine.map((x) => x.start.slice(0, 10))).toEqual(["2026-11-20", "2026-11-27", "2026-12-04", "2026-12-11"]);
    const bad = await errorOf(api.meetings.create(draft({ recurrence: rule({ frequency: "weekly", until: "2026-11-01" }) })));
    expect((bad.details.fields as Record<string, string>).recurrence).toBe("Choose an end date after the first meeting.");
  });

  it("refuses Members who do not lead the project", async () => {
    expect((await errorOf(api.meetings.create(draft()))).code).toBe("forbidden");
    expect((await api.meetings.options()).canCreate).toBe(false);
  });

  it("lets only Admins and Superadmins create a meeting outside a project", async () => {
    as("usr_ayesha");
    expect((await errorOf(api.meetings.create(draft({ projectId: undefined, inviteeIds: ["usr_nadia"] })))).code).toBe("forbidden");
    as("usr_tanvir");
    expect((await api.meetings.create(draft({ projectId: undefined, inviteeIds: ["usr_nadia"], entityId: null }))).project).toBeNull();
  });

  it("checks the fields and says how to fix them", async () => {
    as("usr_farhan");
    const error = await errorOf(api.meetings.create(draft({ title: " ", end: hoursFromNow(47), link: "meet", inviteeIds: ["usr_ayesha"] })));
    expect(error.code).toBe("invalid_input");
    const fields = error.details.fields as Record<string, string>;
    expect(Object.keys(fields).sort()).toEqual(["end", "inviteeIds", "link", "title"]);
    const past = await errorOf(api.meetings.create(draft({ start: hoursFromNow(-2), end: hoursFromNow(-1) })));
    expect((past.details.fields as Record<string, string>).start).toBe("Choose a start time later than now.");
  });

  it("lists projects and people for the form", async () => {
    as("usr_ayesha");
    const lead = await api.meetings.options();
    expect(lead.canCreate).toBe(false);
    expect(lead.projects.find((p) => p.id === "prj_monsoon")?.canCreate).toBe(false);
    as("usr_farhan");
    const options = await api.meetings.options();
    expect(options.canCreateWithoutProject).toBe(true);
    expect(options.projects.find((p) => p.id === "prj_monsoon")?.canCreate).toBe(true);
    expect(options.people.some((p) => p.id === "usr_jamal")).toBe(false);
  });
});

describe("busy invitees (mock)", () => {
  it("reports clashes with occurrences, naming them only when the viewer may see them", async () => {
    as("usr_ayesha");
    await expect(api.meetings.busy({ personIds: ["usr_misbah"], start: "2026-11-25T10:15:00Z", end: "2026-11-25T11:00:00Z" })).rejects.toMatchObject({ status: 403 });
    as("usr_rafi");
    const asAdmin = await api.meetings.busy({ personIds: ["usr_misbah"], start: "2026-11-25T10:15:00Z", end: "2026-11-25T11:00:00Z" });
    expect(asAdmin[0]!.title).toBe("Ledger Mobile check-in");
  });

  it("ignores cancelled meetings", async () => {
    as("usr_tanvir");
    const site = await api.meetings.get("mtg_monsoon_site");
    expect(await api.meetings.busy({ personIds: ["usr_nadia"], start: site.start, end: site.end })).toEqual([]);
  });
});

describe("notes, action items and attendance (mock)", () => {
  it("saves notes on one occurrence only", async () => {
    as("usr_farhan");
    const notes = await api.meetings.saveNotes("mtg_sync__2026-11-18", "PDF fix merged.");
    expect(notes.updatedBy?.id).toBe("usr_farhan");
    expect((await api.meetings.get("mtg_sync__2026-11-18")).hasNotes).toBe(true);
    expect((await api.meetings.get("mtg_sync__2026-11-25")).hasNotes).toBe(false);
    as("usr_misbah");
    expect((await api.meetings.get("mtg_sync__2026-11-18")).notes.text).toBe("PDF fix merged.");
  });

  it("lets editors manage action items and assignees check off only their own", async () => {
    as("usr_farhan");
    const id = "mtg_sync__2026-11-18";
    const added = await api.meetings.addActionItem(id, { text: "Book the projector", assigneeId: "usr_imran", dueDate: "2026-11-19" });
    await api.meetings.removeActionItem(id, added.id);
    expect((await api.meetings.get(id)).actionItems).toHaveLength(0);
    await api.meetings.restoreActionItem(id, added.id);
    expect((await errorOf(api.meetings.addActionItem(id, { text: "x", assigneeId: "usr_nadia" }))).code).toBe("invalid_input");
    as("usr_imran");
    expect((await api.meetings.updateActionItem(id, added.id, { done: true })).done).toBe(true);
    expect((await errorOf(api.meetings.updateActionItem(id, added.id, { text: "Mine now" }))).code).toBe("forbidden");
    as("usr_misbah");
    expect((await errorOf(api.meetings.updateActionItem(id, added.id, { done: false }))).code).toBe("forbidden");
    expect((await errorOf(api.meetings.addActionItem(id, { text: "x" }))).code).toBe("forbidden");
  });

  it("lets the organiser record attendance once the meeting has started", async () => {
    as("usr_farhan");
    const m = await api.meetings.setAttendance("mtg_scr_standup_1118", ["usr_misbah"]);
    expect(m.invitees.find((i) => i.person.id === "usr_misbah")?.attended).toBe(true);
    expect(m.invitees.find((i) => i.person.id === "usr_imran")?.attended).toBe(false);
    expect((await errorOf(api.meetings.setAttendance("mtg_scr_review_1124", []))).code).toBe("conflict");
    as("usr_misbah");
    expect((await errorOf(api.meetings.setAttendance("mtg_scr_standup_1118", []))).code).toBe("forbidden");
  });
});

describe("changing and cancelling (mock)", () => {
  it("changes one occurrence without touching the rest", async () => {
    as("usr_farhan");
    const m = await api.meetings.update("mtg_sync__2026-11-25", { title: "Scriptor sync and demo" }, "this");
    expect(m.id).toBe("mtg_sync__2026-11-25");
    expect(m.series?.id).toBe("mtg_sync");
    const titles = (await api.meetings.list()).filter((x) => x.series?.id === "mtg_sync").map((x) => x.title);
    expect(titles.slice(0, 3)).toEqual(["Scriptor weekly sync", "Scriptor sync and demo", "Scriptor weekly sync"]);
  });

  it("changes this and following occurrences by splitting the series", async () => {
    as("usr_farhan");
    const moved = await api.meetings.update("mtg_sync__2026-12-02", { start: "2026-12-02T08:00:00Z", end: "2026-12-02T09:00:00Z" }, "following");
    expect(moved.start).toBe("2026-12-02T08:00:00.000Z");
    const upcoming = (await api.meetings.list()).filter((x) => x.title === "Scriptor weekly sync");
    const times = upcoming.map((x) => `${x.start.slice(5, 10)} ${x.start.slice(11, 16)}`);
    expect(times.slice(0, 4)).toEqual(["11-18 05:00", "11-25 05:00", "12-02 08:00", "12-09 08:00"]);
    expect(upcoming[0]!.series?.recurrence.until).toBe("2026-12-01");
    expect(upcoming[3]!.series?.id).not.toBe("mtg_sync");
  });

  it("keeps a series' remaining count when it is split", async () => {
    as("usr_ayesha");
    await api.meetings.update("mtg_monsoon_call__2026-12-02", { title: "Monsoon call" }, "following");
    const later = (await api.meetings.list({ projectId: "prj_monsoon" })).filter((x) => x.title === "Monsoon call");
    expect(later.map((x) => x.start.slice(0, 10))).toEqual(["2026-12-02", "2026-12-09", "2026-12-16", "2026-12-23", "2026-12-30"]);
  });

  it("stops repeating from an occurrence with a null rule", async () => {
    as("usr_farhan");
    const m = await api.meetings.update("mtg_sync__2026-11-25", { recurrence: null }, "following");
    expect(m.series).toBeNull();
    const syncs = (await api.meetings.list()).filter((x) => x.title === "Scriptor weekly sync");
    expect(syncs.map((x) => x.start.slice(0, 10))).toEqual(["2026-11-18", "2026-11-25"]);
  });

  it("refuses changes from invitees", async () => {
    expect((await errorOf(api.meetings.update("mtg_sync", { title: "Mine now" }))).code).toBe("forbidden");
    expect((await errorOf(api.meetings.cancel("mtg_sync"))).code).toBe("forbidden");
  });

  it("cancels one occurrence and keeps it on record", async () => {
    as("usr_farhan");
    const m = await api.meetings.cancel("mtg_sync__2026-11-25", "Public holiday.");
    expect(m.status).toBe("cancelled");
    expect(m.permissions.canEdit).toBe(false);
    const syncs = (await api.meetings.list()).filter((x) => x.series?.id === "mtg_sync");
    expect(syncs.map((x) => x.status).slice(0, 3)).toEqual(["scheduled", "cancelled", "scheduled"]);
    expect((await errorOf(api.meetings.cancel("mtg_sync__2026-11-25"))).code).toBe("conflict");
  });

  it("cancels this and following occurrences", async () => {
    as("usr_rafi");
    await api.meetings.cancel("mtg_ledger_checkin__2026-12-09", "Project paused.", "following");
    const checkins = (await api.meetings.list()).filter((x) => x.title === "Ledger Mobile check-in");
    expect(checkins.map((x) => `${x.start.slice(0, 10)} ${x.status}`)).toEqual([
      "2026-11-18 scheduled",
      "2026-11-25 scheduled",
      "2026-12-02 scheduled",
      "2026-12-09 cancelled",
    ]);
  });

  it("cancels a single meeting with a reason", async () => {
    as("usr_farhan");
    const m = await api.meetings.cancel("mtg_scr_review_1124", "Moved to Wednesday.");
    expect(m.cancelReason).toBe("Moved to Wednesday.");
    as("usr_misbah");
    expect((await api.meetings.list()).find((x) => x.id === "mtg_scr_review_1124")?.status).toBe("cancelled");
  });
});
