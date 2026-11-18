import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { MeetingInput } from "@big-brain/types";
import { createApiClient } from "../client";
import { ApiError } from "../errors";
import { FIXTURE_NOW, hoursFromNow } from "../mock/fixtures";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { dhakaWeekBounds, findConflicts, overlaps, resetMockMeetings, setMockMeetingsClock } from "./meetings";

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
    expect(overlaps("2026-11-18T05:00:00Z", "2026-11-18T08:00:00Z", "2026-11-18T06:00:00Z", "2026-11-18T07:00:00Z")).toBe(true);
  });

  it("finds each busy invitee once per clashing meeting, skipping the excluded one", () => {
    const slots = [
      { meetingId: "a", start: "2026-11-18T05:00:00Z", end: "2026-11-18T06:00:00Z", personIds: ["p1", "p2"] },
      { meetingId: "b", start: "2026-11-18T04:00:00Z", end: "2026-11-18T05:30:00Z", personIds: ["p2", "p3"] },
      { meetingId: "c", start: "2026-11-18T09:00:00Z", end: "2026-11-18T10:00:00Z", personIds: ["p1"] },
    ];
    const found = findConflicts(slots, { personIds: ["p1", "p2"], start: "2026-11-18T05:15:00Z", end: "2026-11-18T05:45:00Z" });
    expect(found.map((c) => `${c.slot.meetingId}:${c.personId}`)).toEqual(["b:p2", "a:p1", "a:p2"]);
    const editing = findConflicts(slots, { personIds: ["p1"], start: "2026-11-18T05:00:00Z", end: "2026-11-18T06:00:00Z", excludeMeetingId: "a" });
    expect(editing).toEqual([]);
  });

  it("gives the Dhaka week from Sunday 00:00", () => {
    const week = dhakaWeekBounds(FIXTURE_NOW);
    expect(week.start.toISOString()).toBe("2026-11-14T18:00:00.000Z"); // Sun 15 Nov 00:00 Dhaka
    expect(week.end.toISOString()).toBe("2026-11-21T18:00:00.000Z");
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

  it("returns a day's meetings with from and to", async () => {
    const today = await api.meetings.list({ from: "2026-11-17T18:00:00Z", to: "2026-11-18T18:00:00Z" });
    expect(today.map((m) => m.id)).toEqual(["mtg_scr_standup_1118", "mtg_sync", "mtg_ledger_checkin"]);
  });

  it("lets project members see every meeting of their project, and refuses others", async () => {
    as("usr_karim");
    const scriptor = await api.meetings.list({ projectId: "prj_scriptor", range: "past" });
    expect(scriptor.length).toBeGreaterThan(0);
    as("usr_nadia");
    expect((await errorOf(api.meetings.list({ projectId: "prj_scriptor" }))).code).toBe("forbidden");
    as("usr_farhan"); // Admin, not a Monsoon member
    await expect(api.meetings.list({ projectId: "prj_monsoon" })).resolves.not.toHaveLength(0);
  });

  it("filters by entity for Admins, keeping meetings for both entities", async () => {
    as("usr_tanvir");
    const lab = await api.meetings.list({ entity: "lab", range: "upcoming" });
    expect(lab.every((m) => m.entityId === "lab" || m.entityId === null)).toBe(true);
    expect(lab.some((m) => m.id === "mtg_townhall")).toBe(true);
  });

  it("is empty in the empty scenario and fails in the error scenario", async () => {
    setMockSettings({ scenario: "empty" });
    await expect(api.meetings.list()).resolves.toEqual([]);
    setMockSettings({ scenario: "error" });
    expect((await errorOf(api.meetings.list())).code).toBe("server_error");
  });
});

describe("meeting detail access (mock)", () => {
  it("opens for invitees with their permissions", async () => {
    const m = await api.meetings.get("mtg_sync");
    expect(m.isInvited).toBe(true);
    expect(m.permissions).toMatchObject({ canRespond: true, canEditNotes: true, canEdit: false, canCancel: false });
  });

  it("refuses people outside the meeting and its project", async () => {
    as("usr_nadia");
    expect((await errorOf(api.meetings.get("mtg_sync"))).code).toBe("forbidden");
    expect((await errorOf(api.meetings.get("mtg_nope"))).code).toBe("not_found");
  });

  it("lets a project member read a meeting they are not invited to, without answering or editing notes", async () => {
    as("usr_tahmina"); // In Monsoon Sensors, not invited to the weekly call
    const m = await api.meetings.get("mtg_monsoon_call");
    expect(m.isInvited).toBe(false);
    expect(m.permissions).toMatchObject({ canRespond: false, canEditNotes: false, canManageActionItems: false });
    expect((await api.meetings.list()).some((x) => x.id === "mtg_monsoon_call")).toBe(false);
    expect((await api.meetings.list({ projectId: "prj_monsoon" })).some((x) => x.id === "mtg_monsoon_call")).toBe(true);
  });

  it("gives the organiser, the project Lead and Admins edit and cancel rights", async () => {
    as("usr_farhan");
    expect((await api.meetings.get("mtg_sync")).permissions.canCancel).toBe(true);
    as("usr_rafi"); // Admin
    expect((await api.meetings.get("mtg_sync")).permissions.canEdit).toBe(true);
    as("usr_ayesha"); // Lead of Monsoon, organiser of the weekly call
    expect((await api.meetings.get("mtg_monsoon_call")).permissions.canEdit).toBe(true);
  });
});

describe("creating meetings (mock)", () => {
  it("lets a project Lead create a meeting for their project", async () => {
    as("usr_ayesha");
    const m = await api.meetings.create(draft({ projectId: "prj_monsoon", inviteeIds: ["usr_nadia", "usr_tahmina"] }));
    expect(m.organizer.id).toBe("usr_ayesha");
    expect(m.invitees.map((i) => i.person.id)).toEqual(["usr_nadia", "usr_tahmina"]);
    expect(m.entityId).toBe("lab");
    as("usr_nadia");
    const mine = await api.meetings.list();
    expect(mine.some((x) => x.id === m.id && x.myResponse === null)).toBe(true);
  });

  it("refuses Members who do not lead the project", async () => {
    expect((await errorOf(api.meetings.create(draft()))).code).toBe("forbidden");
    expect((await api.meetings.options()).canCreate).toBe(false);
  });

  it("lets only Admins and Superadmins create a meeting outside a project", async () => {
    as("usr_ayesha");
    expect((await errorOf(api.meetings.create(draft({ projectId: undefined, inviteeIds: ["usr_nadia"] })))).code).toBe("forbidden");
    as("usr_tanvir");
    const m = await api.meetings.create(draft({ projectId: undefined, inviteeIds: ["usr_nadia", "usr_misbah"], entityId: null }));
    expect(m.project).toBeNull();
  });

  it("checks the fields and says how to fix them", async () => {
    as("usr_farhan");
    const error = await errorOf(
      api.meetings.create(draft({ title: " ", end: hoursFromNow(47), link: "meet", inviteeIds: ["usr_ayesha"] })),
    );
    expect(error.code).toBe("invalid_input");
    const fields = error.details.fields as Record<string, string>;
    expect(Object.keys(fields).sort()).toEqual(["end", "inviteeIds", "link", "title"]);
    expect(fields.inviteeIds).toContain("not in Scriptor");
    const past = await errorOf(api.meetings.create(draft({ start: hoursFromNow(-2), end: hoursFromNow(-1) })));
    expect((past.details.fields as Record<string, string>).start).toBe("Choose a start time later than now.");
  });

  it("lists projects and people for the form", async () => {
    as("usr_ayesha");
    const options = await api.meetings.options();
    expect(options.canCreateWithoutProject).toBe(false);
    expect(options.projects.find((p) => p.id === "prj_monsoon")?.canCreate).toBe(true);
    expect(options.projects.find((p) => p.id === "prj_bangla_nlp")?.canCreate).toBe(false);
    expect(options.projects.some((p) => p.id === "prj_website")).toBe(false);
    expect(options.people.some((p) => p.id === "usr_jamal")).toBe(false);
  });
});

describe("busy invitees (mock)", () => {
  it("reports invitees with a clashing meeting, naming it only when the viewer may see it", async () => {
    as("usr_ayesha");
    const busy = await api.meetings.busy({
      personIds: ["usr_misbah", "usr_nadia"],
      start: "2026-11-18T10:15:00Z", // 16:15 Dhaka
      end: "2026-11-18T11:00:00Z",
    });
    expect(busy).toHaveLength(1);
    expect(busy[0]!.person.id).toBe("usr_misbah");
    expect(busy[0]!.title).toBeNull(); // Ledger check-in: Ayesha is not in Ledger Mobile
    as("usr_rafi");
    const asAdmin = await api.meetings.busy({ personIds: ["usr_misbah"], start: "2026-11-18T10:15:00Z", end: "2026-11-18T11:00:00Z" });
    expect(asAdmin[0]!.title).toBe("Ledger Mobile check-in");
  });

  it("ignores cancelled meetings and invitees who said no", async () => {
    as("usr_tanvir");
    const site = await api.meetings.get("mtg_monsoon_site");
    expect(await api.meetings.busy({ personIds: ["usr_nadia"], start: site.start, end: site.end })).toEqual([]);
    const townhall = await api.meetings.get("mtg_townhall");
    expect(await api.meetings.busy({ personIds: ["usr_imran"], start: townhall.start, end: townhall.end })).toEqual([]);
  });
});

describe("answers, notes, action items and attendance (mock)", () => {
  it("records an invitee's answer and refuses the organiser and outsiders", async () => {
    const m = await api.meetings.respond("mtg_ledger_checkin", "maybe");
    expect(m.myResponse).toBe("maybe");
    as("usr_rafi");
    expect((await errorOf(api.meetings.respond("mtg_ledger_checkin", "yes"))).code).toBe("forbidden");
    as("usr_misbah");
    expect((await errorOf(api.meetings.respond("mtg_ledger_design", "yes"))).code).toBe("conflict");
  });

  it("saves notes for invitees only", async () => {
    const notes = await api.meetings.saveNotes("mtg_sync", "PDF fix merged.");
    expect(notes.updatedBy?.id).toBe("usr_misbah");
    expect((await api.meetings.get("mtg_sync")).hasNotes).toBe(true);
    as("usr_imran");
    await api.meetings.saveNotes("mtg_sync", "PDF fix merged. Comments next.");
    as("usr_tanvir"); // Superadmin, can read it but is not invited
    expect((await errorOf(api.meetings.saveNotes("mtg_sync", "x"))).code).toBe("forbidden");
  });

  it("adds, checks off, removes and restores action items", async () => {
    const added = await api.meetings.addActionItem("mtg_sync", { text: "Book the projector", assigneeId: "usr_imran", dueDate: "2026-11-19" });
    expect(added.assignee?.id).toBe("usr_imran");
    const done = await api.meetings.updateActionItem("mtg_sync", added.id, { done: true });
    expect(done.done).toBe(true);
    expect((await api.meetings.get("mtg_sync")).openActionItems).toBe(0);
    await api.meetings.removeActionItem("mtg_sync", added.id);
    expect((await api.meetings.get("mtg_sync")).actionItems).toHaveLength(0);
    await api.meetings.restoreActionItem("mtg_sync", added.id);
    expect((await api.meetings.get("mtg_sync")).actionItems).toHaveLength(1);
    const outsider = await errorOf(api.meetings.addActionItem("mtg_sync", { text: "x", assigneeId: "usr_nadia" }));
    expect(outsider.code).toBe("invalid_input");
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
  it("keeps answers when the time stays and clears them when it moves", async () => {
    as("usr_farhan");
    const same = await api.meetings.update("mtg_scr_review_1124", { title: "Scriptor sprint review and demo" });
    expect(same.invitees.find((i) => i.person.id === "usr_rafi")?.response).toBe("yes");
    const moved = await api.meetings.update("mtg_scr_review_1124", { start: hoursFromNow(150), end: hoursFromNow(151) });
    expect(moved.invitees.every((i) => i.response === null)).toBe(true);
  });

  it("refuses changes from invitees who do not manage the meeting", async () => {
    expect((await errorOf(api.meetings.update("mtg_sync", { title: "Mine now" }))).code).toBe("forbidden");
    expect((await errorOf(api.meetings.cancel("mtg_sync"))).code).toBe("forbidden");
  });

  it("cancels with a reason, keeps the meeting on record and blocks answers", async () => {
    as("usr_farhan");
    const m = await api.meetings.cancel("mtg_sync", "Moved to Thursday.");
    expect(m.status).toBe("cancelled");
    expect(m.cancelReason).toBe("Moved to Thursday.");
    expect(m.permissions.canEdit).toBe(false);
    expect((await errorOf(api.meetings.cancel("mtg_sync"))).code).toBe("conflict");
    as("usr_misbah");
    expect((await api.meetings.list()).find((x) => x.id === "mtg_sync")?.status).toBe("cancelled");
    expect((await errorOf(api.meetings.respond("mtg_sync", "yes"))).code).toBe("conflict");
  });
});
