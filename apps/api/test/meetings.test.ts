import { schema } from "@big-brain/db";
import { dhakaDayKey, dhakaToUtc } from "@big-brain/shared";
import type { Meeting, MeetingConflict, MeetingPlanningOptions, MeetingSummary } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as meetingsSeed } from "../src/modules/meetings/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { addDays, expandOccurrences, findConflicts, overlaps } from "../src/modules/meetings/recurrence";
import { call, db, json, seedModule, seedPeople } from "./helpers";

const DAY = 86_400_000;

/** A Dhaka wall-clock time `days` from now (at least 2, so it is always in the future). */
function future(days: number, hour = 10): { start: string; end: string; day: string } {
  const day = dhakaDayKey(Date.now() + days * DAY);
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return { start: dhakaToUtc(y, m, d, hour).toISOString(), end: dhakaToUtc(y, m, d, hour + 1).toISOString(), day };
}

const room = { kind: "in-person" as const, place: "Lab meeting room" };

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(meetingsSeed);
});

describe("meetings: creating", () => {
  it("needs an Admin or Superadmin: members and project leads join meetings, they do not call them", async () => {
    const t = future(3);
    const body = { title: "Scriptor chat", ...t, ...room, inviteeIds: ["usr_imran"] };
    expect((await call("POST", "/api/v1/projects/prj_scriptor/meetings", { as: "usr_misbah", body })).status).toBe(403);
    expect((await call("POST", "/api/v1/projects/prj_scriptor/meetings", { as: "usr_nadia", body })).status).toBe(403);
    expect((await call("POST", "/api/v1/meetings", { as: "usr_ayesha", body: { ...body, inviteeIds: ["usr_nadia"] } })).status).toBe(403);
    // A project's Lead is still not enough.
    expect((await call("POST", "/api/v1/projects/prj_monsoon/meetings", { as: "usr_ayesha", body: { ...body, title: "Lead call", inviteeIds: ["usr_nadia"] } })).status).toBe(403);
    const lead = await json<Meeting>("POST", "/api/v1/projects/prj_monsoon/meetings", { as: "usr_farhan", body: { ...body, title: "Project call", inviteeIds: ["usr_nadia"] } });
    expect(lead.isOrganizer).toBe(true);
    expect(lead.project?.id).toBe("prj_monsoon");
    expect(lead.permissions.canEdit).toBe(true);
    const admin = await json<Meeting>("POST", "/api/v1/meetings", { as: "usr_farhan", body: { ...body, title: "Town hall", entityId: null, inviteeIds: ["usr_misbah", "usr_nadia"] } });
    expect(admin.project).toBeNull();
  });

  it("checks the fields", async () => {
    const t = future(3);
    const res = await call("POST", "/api/v1/meetings", { as: "usr_farhan", body: { title: " ", start: t.start, end: t.start, kind: "online", inviteeIds: [] } });
    expect(res.status).toBe(400);
    const error = ((await res.json()) as { error: { details: { fields: Record<string, string> } } }).error;
    expect(Object.keys(error.details.fields).sort()).toEqual(["end", "inviteeIds", "link", "title"]);
  });

  it("writes the notification, email and push rows with the meeting, and wakes nobody for the organizer", async () => {
    const t = future(4);
    const m = await json<Meeting>("POST", "/api/v1/meetings", { as: "usr_farhan", body: { title: "Notice test", ...t, ...room, inviteeIds: ["usr_misbah", "usr_farhan"] } });
    const rows = await db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, "usr_misbah"), eq(schema.notifications.kind, "meeting_invite"))).all();
    expect(rows.some((r) => r.payload.link === `/meetings/view/?id=${m.id}`)).toBe(true);
    const own = await db().select().from(schema.notifications).where(eq(schema.notifications.userId, "usr_farhan")).all();
    expect(own.some((r) => r.kind === "meeting_invite")).toBe(false);
    const outbox = await db().select().from(schema.outbox).where(eq(schema.outbox.recipient, "misbah@big-matrix.com")).all();
    expect(outbox.some((o) => (o.payload as { subject?: string }).subject?.includes("Notice test"))).toBe(true);
  });
});

describe("meetings: reading", () => {
  it("shows a meeting to invitees, project members and Admins, and refuses an outsider", async () => {
    const t = future(5);
    const m = await json<Meeting>("POST", "/api/v1/projects/prj_scriptor/meetings", { as: "usr_farhan", body: { title: "Pairing", ...t, ...room, inviteeIds: ["usr_misbah"] } });
    expect((await json<Meeting>("GET", `/api/v1/meetings/${m.id}`, { as: "usr_misbah" })).isInvited).toBe(true);
    const member = await json<Meeting>("GET", `/api/v1/meetings/${m.id}`, { as: "usr_imran" });
    expect(member.isInvited).toBe(false);
    expect(member.permissions.canEdit).toBe(false);
    expect((await json<Meeting>("GET", `/api/v1/meetings/${m.id}`, { as: "usr_tanvir" })).permissions.canEdit).toBe(true);
    expect((await call("GET", `/api/v1/meetings/${m.id}`, { as: "usr_nadia" })).status).toBe(403);
    expect((await call("GET", "/api/v1/meetings/mtg_nope", { as: "usr_nadia" })).status).toBe(404);
    const mine = (id: string) => json<MeetingSummary[]>("GET", `/api/v1/me/meetings?from=${t.start}&to=${t.end}`, { as: id });
    expect((await mine("usr_misbah")).some((x) => x.id === m.id)).toBe(true);
    expect((await mine("usr_imran")).some((x) => x.id === m.id)).toBe(false);
    const project = await json<MeetingSummary[]>("GET", `/api/v1/projects/prj_scriptor/meetings?from=${t.start}&to=${t.end}`, { as: "usr_imran" });
    expect(project.some((x) => x.id === m.id)).toBe(true);
    expect((await call("GET", `/api/v1/projects/prj_scriptor/meetings?from=${t.start}&to=${t.end}`, { as: "usr_nadia" })).status).toBe(403);
  });

  it("lists every meeting in the window for an Admin who asks for show=all, and only their own otherwise", async () => {
    const t = future(6);
    const m = await json<Meeting>("POST", "/api/v1/projects/prj_scriptor/meetings", { as: "usr_farhan", body: { title: "Show all check", ...t, ...room, inviteeIds: ["usr_misbah"] } });
    const window = `from=${t.start}&to=${t.end}`;
    const ids = async (query: string, as: string) => (await json<MeetingSummary[]>("GET", `/api/v1/me/meetings?${window}${query}`, { as })).map((x) => x.id);
    // Rafi (Admin) is neither organiser nor invitee.
    expect(await ids("", "usr_rafi")).not.toContain(m.id);
    expect(await ids("&show=mine", "usr_rafi")).not.toContain(m.id);
    expect(await ids("&show=all", "usr_rafi")).toContain(m.id);
    expect(await ids("&show=all", "usr_tanvir")).toContain(m.id);
    // A Member asking for everything still gets only their own meetings.
    expect(await ids("&show=all", "usr_imran")).not.toContain(m.id);
    expect(await ids("&show=all", "usr_misbah")).toContain(m.id);
    expect((await call("GET", `/api/v1/me/meetings?${window}&show=everyone`, { as: "usr_rafi" })).status).toBe(400);
  });

  it("serves the seeded demo meetings with the mock's ids", async () => {
    const m = await json<Meeting>("GET", "/api/v1/meetings/mtg_ledger_design", { as: "usr_misbah" });
    expect(m.title).toBe("Ledger Mobile design review");
    expect(m.invitees.map((i) => i.person.id).sort()).toEqual(["usr_karim", "usr_misbah"]);
    expect(m.invitees.every((i) => i.attended === true)).toBe(true);
    expect(m.actionItems).toHaveLength(2);
    expect(m.notes.text).toContain("Transaction list approved");
    expect((await json<Meeting>("GET", "/api/v1/meetings/mtg_web_handover", { as: "usr_imran" })).status).toBe("cancelled");
  });

  it("gives Admins the options for the form and Members none", async () => {
    const admin = await json<MeetingPlanningOptions>("GET", "/api/v1/me/meetings/options", { as: "usr_farhan" });
    expect(admin.canCreateWithoutProject).toBe(true);
    expect(admin.projects.length).toBeGreaterThan(2);
    expect(admin.people.every((p) => p.id !== "usr_jamal")).toBe(true);
    const member = await json<MeetingPlanningOptions>("GET", "/api/v1/me/meetings/options", { as: "usr_misbah" });
    expect(member.canCreate).toBe(false);
    const lead = await json<MeetingPlanningOptions>("GET", "/api/v1/me/meetings/options", { as: "usr_ayesha" });
    expect(lead.canCreate).toBe(false);
    expect(lead.projects.find((p) => p.id === "prj_monsoon")?.canCreate).toBe(false);
    expect(admin.projects.find((p) => p.id === "prj_monsoon")?.canCreate).toBe(true);
  });
});

describe("meetings: recurrence", () => {
  it("expands weekly, monthly and counted rules in Dhaka time", () => {
    const first = { start: Date.parse("2026-11-18T05:00:00Z"), end: Date.parse("2026-11-18T06:00:00Z") };
    const weekly = expandOccurrences({ frequency: "weekly", interval: 1, until: null, count: 3 }, first, { from: 0, to: Date.parse("2027-12-31T00:00:00Z") });
    expect(weekly.map((o) => o.date)).toEqual(["2026-11-18", "2026-11-25", "2026-12-02"]);
    const jan31 = { start: Date.parse("2026-01-31T05:00:00Z"), end: Date.parse("2026-01-31T06:00:00Z") };
    const monthly = expandOccurrences({ frequency: "monthly", interval: 1, until: null, count: 4 }, jan31, { from: 0, to: Date.parse("2027-12-31T00:00:00Z") });
    expect(monthly.map((o) => o.date)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
    const late = { start: Date.parse("2026-11-18T19:00:00Z"), end: Date.parse("2026-11-18T20:00:00Z") }; // 01:00 Thu in Dhaka
    expect(expandOccurrences({ frequency: "daily", interval: 1, until: "2026-11-20", count: null }, late, { from: 0, to: Date.parse("2027-01-01T00:00:00Z") }).map((o) => o.date)).toEqual(["2026-11-19", "2026-11-20"]);
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(overlaps(1, 2, 2, 3)).toBe(false);
    expect(findConflicts([{ meetingId: "a", start: 1, end: 5, personIds: ["p"] }], { personIds: ["p"], start: 4, end: 6 })).toHaveLength(1);
  });

  it("creates a series that opens on its first occurrence, with occurrence ids", async () => {
    const t = future(3);
    const first = await json<Meeting>("POST", "/api/v1/projects/prj_monsoon/meetings", {
      as: "usr_farhan",
      body: { title: "Weekly lab call", ...t, kind: "online", link: "https://meet.google.com/abc-defg-hij", inviteeIds: ["usr_nadia"], recurrence: { frequency: "weekly", interval: 1, until: null, count: 3 } },
    });
    expect(first.id).toMatch(/^mts_.+__\d{4}-\d{2}-\d{2}$/);
    expect(first.id.endsWith(`__${t.day}`)).toBe(true);
    expect(first.series?.recurrence.count).toBe(3);
    const seriesId = first.series?.id as string;
    expect((await json<Meeting>("GET", `/api/v1/meetings/${seriesId}`, { as: "usr_nadia" })).id).toBe(first.id);

    const list = await json<MeetingSummary[]>("GET", `/api/v1/me/meetings?from=${t.start}&to=${new Date(Date.parse(t.start) + 40 * DAY).toISOString()}`, { as: "usr_nadia" });
    const ids = list.filter((m) => m.series?.id === seriesId).map((m) => m.id);
    expect(ids).toEqual([0, 7, 14].map((n) => `${seriesId}__${addDays(t.day, n)}`));

    // Changing one occurrence stores it and leaves the others alone.
    const second = ids[1] as string;
    const edited = await json<Meeting>("PATCH", `/api/v1/meetings/${second}?scope=this`, { as: "usr_ayesha", body: { title: "Moved lab call" } });
    expect(edited.title).toBe("Moved lab call");
    const after = await json<MeetingSummary[]>("GET", `/api/v1/me/meetings?from=${t.start}&to=${new Date(Date.parse(t.start) + 40 * DAY).toISOString()}`, { as: "usr_nadia" });
    expect(after.filter((m) => m.series?.id === seriesId).map((m) => m.title)).toEqual(["Weekly lab call", "Moved lab call", "Weekly lab call"]);

    // This and following: the series splits and later occurrences take the new title.
    const third = ids[2] as string;
    await json<Meeting>("PATCH", `/api/v1/meetings/${third}?scope=following`, { as: "usr_ayesha", body: { title: "New lab call" } });
    const split = await json<MeetingSummary[]>("GET", `/api/v1/me/meetings?from=${t.start}&to=${new Date(Date.parse(t.start) + 40 * DAY).toISOString()}`, { as: "usr_nadia" });
    expect(split.filter((m) => m.title.endsWith("lab call")).map((m) => m.title)).toEqual(["Weekly lab call", "Moved lab call", "New lab call"]);
  });
});

describe("meetings: cancelling", () => {
  it("keeps the record, refuses a second cancel and a non-manager", async () => {
    const t = future(6);
    const m = await json<Meeting>("POST", "/api/v1/meetings", { as: "usr_farhan", body: { title: "Cancel me", ...t, ...room, inviteeIds: ["usr_misbah"] } });
    expect((await call("POST", `/api/v1/meetings/${m.id}/cancel`, { as: "usr_misbah", body: {} })).status).toBe(403);
    const cancelled = await json<Meeting>("POST", `/api/v1/meetings/${m.id}/cancel`, { as: "usr_farhan", body: { reason: "Clash with the town hall" } });
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancelReason).toBe("Clash with the town hall");
    expect((await call("POST", `/api/v1/meetings/${m.id}/cancel`, { as: "usr_farhan", body: {} })).status).toBe(409);
    const again = await json<Meeting>("GET", `/api/v1/meetings/${m.id}`, { as: "usr_misbah" });
    expect(again.status).toBe("cancelled");
    expect(again.permissions.canEdit).toBe(false);
    const note = await db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, "usr_misbah"), eq(schema.notifications.kind, "meeting_changed"))).all();
    expect(note.some((r) => r.payload.title.includes("cancelled"))).toBe(true);
    expect((await call("PATCH", `/api/v1/meetings/${m.id}`, { as: "usr_farhan", body: { title: "Revive" } })).status).toBe(409);
  });

  it("cancels this and following occurrences of a series", async () => {
    const t = future(3);
    const first = await json<Meeting>("POST", "/api/v1/meetings", {
      as: "usr_farhan",
      body: { title: "Standing sync", ...t, ...room, inviteeIds: ["usr_misbah"], recurrence: { frequency: "weekly", interval: 1, until: null, count: 4 } },
    });
    const seriesId = first.series?.id as string;
    const second = `${seriesId}__${addDays(t.day, 7)}`;
    await json<Meeting>("POST", `/api/v1/meetings/${second}/cancel`, { as: "usr_farhan", body: { scope: "following" } });
    const list = await json<MeetingSummary[]>("GET", `/api/v1/me/meetings?from=${t.start}&to=${new Date(Date.parse(t.start) + 40 * DAY).toISOString()}`, { as: "usr_misbah" });
    const mine = list.filter((m) => m.series?.id === seriesId);
    expect(mine.map((m) => `${m.id.slice(-10)}:${m.status}`)).toEqual([`${t.day}:scheduled`, `${addDays(t.day, 7)}:cancelled`]);
  });
});

describe("meetings: notes, action items and attendance", () => {
  it("lets only the organizer, Lead and Admins write notes", async () => {
    expect((await call("PUT", "/api/v1/meetings/mtg_ledger_design/notes", { as: "usr_misbah", body: { text: "Mine" } })).status).toBe(403);
    expect((await call("PUT", "/api/v1/meetings/mtg_ledger_design/notes", { as: "usr_nadia", body: { text: "Mine" } })).status).toBe(403);
    const saved = await json<{ text: string; updatedBy: { id: string } }>("PUT", "/api/v1/meetings/mtg_ledger_design/notes", { as: "usr_rafi", body: { text: "Approved with changes." } });
    expect(saved.updatedBy.id).toBe("usr_rafi");
    const m = await json<Meeting>("GET", "/api/v1/meetings/mtg_ledger_design", { as: "usr_misbah" });
    expect(m.notes.text).toBe("Approved with changes.");
    expect(m.permissions.canEditNotes).toBe(false);
  });

  it("lets assignees check off only their own items", async () => {
    const item = "mai_mtg_ledger_design_2"; // "Draft the over-budget state", assigned to Misbah
    expect((await call("PATCH", `/api/v1/meetings/mtg_ledger_design/action-items/${item}`, { as: "usr_misbah", body: { text: "Changed" } })).status).toBe(403);
    expect((await call("PATCH", `/api/v1/meetings/mtg_ledger_design/action-items/${item}`, { as: "usr_karim", body: { done: true } })).status).toBe(403);
    const done = await json<{ done: boolean }>("PATCH", `/api/v1/meetings/mtg_ledger_design/action-items/${item}`, { as: "usr_misbah", body: { done: true } });
    expect(done.done).toBe(true);
    const added = await json<{ id: string; assignee: { id: string } }>("POST", "/api/v1/meetings/mtg_ledger_design/action-items", { as: "usr_rafi", body: { text: "Share the final spacing", assigneeId: "usr_karim", dueDate: "2026-12-01" } });
    expect(added.assignee.id).toBe("usr_karim");
    expect((await call("POST", "/api/v1/meetings/mtg_ledger_design/action-items", { as: "usr_rafi", body: { text: "Outsider task", assigneeId: "usr_nadia" } })).status).toBe(400);
    expect((await call("DELETE", `/api/v1/meetings/mtg_ledger_design/action-items/${added.id}`, { as: "usr_misbah" })).status).toBe(403);
    expect((await call("DELETE", `/api/v1/meetings/mtg_ledger_design/action-items/${added.id}`, { as: "usr_rafi" })).status).toBe(204);
    expect((await json<Meeting>("GET", "/api/v1/meetings/mtg_ledger_design", { as: "usr_rafi" })).actionItems.some((a) => a.id === added.id)).toBe(false);
    const restored = await json<{ id: string }>("POST", `/api/v1/meetings/mtg_ledger_design/action-items/${added.id}/restore`, { as: "usr_rafi" });
    expect(restored.id).toBe(added.id);
  });

  it("records attendance only after the meeting has started", async () => {
    const t = future(3);
    const m = await json<Meeting>("POST", "/api/v1/meetings", { as: "usr_farhan", body: { title: "Not yet", ...t, ...room, inviteeIds: ["usr_misbah"] } });
    expect((await call("PUT", `/api/v1/meetings/${m.id}/attendance`, { as: "usr_farhan", body: { attendedIds: [] } })).status).toBe(409);
    expect((await call("PUT", "/api/v1/meetings/mtg_ledger_design/attendance", { as: "usr_misbah", body: { attendedIds: [] } })).status).toBe(403);
    const past = await json<Meeting>("PUT", "/api/v1/meetings/mtg_ledger_design/attendance", { as: "usr_rafi", body: { attendedIds: ["usr_misbah"] } });
    expect(past.invitees.find((i) => i.person.id === "usr_misbah")?.attended).toBe(true);
    expect(past.invitees.find((i) => i.person.id === "usr_karim")?.attended).toBe(false);
  });

  it("stores a series occurrence the first time it gets notes", async () => {
    const t = future(3);
    const first = await json<Meeting>("POST", "/api/v1/meetings", {
      as: "usr_farhan",
      body: { title: "Notes series", ...t, ...room, inviteeIds: ["usr_misbah"], recurrence: { frequency: "weekly", interval: 1, until: null, count: 3 } },
    });
    await json("PUT", `/api/v1/meetings/${first.id}/notes`, { as: "usr_farhan", body: { text: "First notes" } });
    const next = `${first.series?.id}__${addDays(t.day, 7)}`;
    expect((await json<Meeting>("GET", `/api/v1/meetings/${first.id}`, { as: "usr_misbah" })).notes.text).toBe("First notes");
    expect((await json<Meeting>("GET", `/api/v1/meetings/${next}`, { as: "usr_misbah" })).notes.text).toBe("");
  });
});

describe("meetings: busy check", () => {
  it("lists invitees with a clashing meeting, and the title only to people who may see it", async () => {
    const t = future(7, 14);
    await json<Meeting>("POST", "/api/v1/projects/prj_monsoon/meetings", { as: "usr_farhan", body: { title: "Busy block", ...t, ...room, inviteeIds: ["usr_nadia"] } });
    const hits = await json<MeetingConflict[]>("POST", "/api/v1/meetings/busy", { as: "usr_farhan", body: { personIds: ["usr_nadia", "usr_misbah"], start: t.start, end: t.end } });
    expect(hits.map((h) => h.person.id)).toEqual(["usr_nadia"]);
    expect(hits[0]?.title).toBe("Busy block");
    const anon = await json<MeetingConflict[]>("POST", "/api/v1/meetings/busy", { as: "usr_rafi", body: { personIds: ["usr_nadia"], start: t.start, end: t.end } });
    expect(anon).toHaveLength(1);
    expect((await call("POST", "/api/v1/meetings/busy", { as: "usr_misbah", body: { personIds: ["usr_nadia"], start: t.start, end: t.end } })).status).toBe(403);
  });
});

describe("meetings: waiting-room poster", () => {
  const html = "<!doctype html><html><body><h1>Town hall</h1></body></html>";

  it("lets only the organizer, Lead and Admins upload, and everyone invited read it", async () => {
    expect((await json<{ html: string | null }>("GET", "/api/v1/meetings/mtg_ledger_design/poster", { as: "usr_misbah" })).html).toBeNull();
    expect((await call("PUT", "/api/v1/meetings/mtg_ledger_design/poster", { as: "usr_misbah", body: { html } })).status).toBe(403);
    expect((await call("PUT", "/api/v1/meetings/mtg_ledger_design/poster", { as: "usr_nadia", body: { html } })).status).toBe(403);
    const saved = await json<{ html: string }>("PUT", "/api/v1/meetings/mtg_ledger_design/poster", { as: "usr_rafi", body: { html } });
    expect(saved.html).toBe(html);
    expect((await json<{ html: string }>("GET", "/api/v1/meetings/mtg_ledger_design/poster", { as: "usr_misbah" })).html).toBe(html);
  });

  it("refuses an empty or oversized file", async () => {
    expect((await call("PUT", "/api/v1/meetings/mtg_ledger_design/poster", { as: "usr_rafi", body: { html: "<p>" } })).status).toBe(400);
    expect((await call("PUT", "/api/v1/meetings/mtg_ledger_design/poster", { as: "usr_rafi", body: { html: "x".repeat(400_001) } })).status).toBe(400);
  });

  it("removes it, and one poster serves every occurrence of a series", async () => {
    expect((await call("DELETE", "/api/v1/meetings/mtg_ledger_design/poster", { as: "usr_misbah" })).status).toBe(403);
    expect((await call("DELETE", "/api/v1/meetings/mtg_ledger_design/poster", { as: "usr_rafi" })).status).toBe(204);
    expect((await json<{ html: string | null }>("GET", "/api/v1/meetings/mtg_ledger_design/poster", { as: "usr_rafi" })).html).toBeNull();
    const t = future(5);
    const first = await json<Meeting>("POST", "/api/v1/meetings", {
      as: "usr_farhan",
      body: { title: "Weekly sync", ...t, ...room, inviteeIds: ["usr_misbah"], recurrence: { frequency: "weekly", interval: 1, until: null, count: 4 } },
    });
    await json("PUT", `/api/v1/meetings/${first.id}/poster`, { as: "usr_farhan", body: { html } });
    const next = (await json<MeetingSummary[]>("GET", "/api/v1/me/meetings?range=upcoming", { as: "usr_farhan" })).find((m) => m.title === "Weekly sync" && m.id !== first.id);
    expect(next).toBeDefined();
    expect((await json<{ html: string }>("GET", `/api/v1/meetings/${next?.id}/poster`, { as: "usr_misbah" })).html).toBe(html);
  });
});
