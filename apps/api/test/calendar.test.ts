import { schema } from "@big-brain/db";
import { dhakaDayKey, dhakaToUtc } from "@big-brain/shared";
import type { CalendarLink, CalendarSettings, Meeting } from "@big-brain/types";
import { and, eq, isNull, ne } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as meetingsSeed } from "../src/modules/meetings/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

const DAY = 86_400_000;

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(meetingsSeed);
});

/** Creates (201) or resets (200) a person's link. Storage is shared by the tests in this file. */
async function createLink(as: string): Promise<CalendarLink> {
  const res = await call("POST", "/api/v1/me/calendar/link", { as });
  expect([200, 201]).toContain(res.status);
  return (await res.json()) as CalendarLink;
}

async function feed(link: CalendarLink | string): Promise<Response> {
  return call("GET", new URL(typeof link === "string" ? link : link.url).pathname);
}

async function feedText(link: CalendarLink): Promise<string> {
  const res = await feed(link);
  expect(res.status).toBe(200);
  return (await res.text()).replace(/\r\n /g, "");
}

function inDays(days: number, hour = 10): { start: string; end: string; day: string } {
  const day = dhakaDayKey(Date.now() + days * DAY);
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return { start: dhakaToUtc(y, m, d, hour).toISOString(), end: dhakaToUtc(y, m, d, hour + 1).toISOString(), day };
}

/** An open card in a project, given a due date and these assignees. */
async function dueCard(projectId: string, assigneeIds: string[], days: number) {
  const card = await db()
    .select()
    .from(schema.cards)
    .where(and(eq(schema.cards.projectId, projectId), isNull(schema.cards.archivedAt), isNull(schema.cards.completedAt)))
    .get();
  if (!card) throw new Error(`No open card in ${projectId}`);
  const dueOn = dhakaDayKey(Date.now() + days * DAY);
  await db().update(schema.cards).set({ dueOn }).where(eq(schema.cards.id, card.id));
  await db().delete(schema.cardAssignees).where(eq(schema.cardAssignees.cardId, card.id));
  if (assigneeIds.length) await db().insert(schema.cardAssignees).values(assigneeIds.map((userId) => ({ cardId: card.id, userId })));
  return { ...card, dueOn };
}

describe("calendar settings", () => {
  it("needs a signed-in person", async () => {
    expect((await call("GET", "/api/v1/me/calendar")).status).toBe(401);
    expect((await call("POST", "/api/v1/me/calendar/link")).status).toBe(401);
  });

  it("starts with meetings, card deadlines and Log Book on, led projects off, and Google unavailable", async () => {
    const s = await json<CalendarSettings>("GET", "/api/v1/me/calendar", { as: "usr_misbah" });
    expect(s.items).toEqual({ meetings: true, cardDeadlines: true, logbook: true, ledProjects: false });
    expect(s.link.active).toBe(false);
    expect(s.google).toMatchObject({ available: false, status: "not_connected" });
  });

  it("saves switches and validates them", async () => {
    const s = await json<CalendarSettings>("PATCH", "/api/v1/me/calendar", { as: "usr_misbah", body: { ledProjects: true, logbook: false } });
    expect(s.items).toEqual({ meetings: true, cardDeadlines: true, logbook: false, ledProjects: true });
    expect((await call("PATCH", "/api/v1/me/calendar", { as: "usr_misbah", body: { meetings: "yes" } })).status).toBe(400);
  });

  it("refuses Google connect while it is not set up", async () => {
    expect((await call("POST", "/api/v1/me/calendar/google/connect", { as: "usr_misbah" })).status).toBe(409);
  });
});

describe("calendar link", () => {
  it("is created once, shown once, audited, and the feed is a valid calendar", async () => {
    const created = await call("POST", "/api/v1/me/calendar/link", { as: "usr_misbah" });
    expect(created.status).toBe(201);
    const link = (await created.json()) as CalendarLink;
    expect(link.url).toMatch(/\/api\/v1\/calendar\/[A-Za-z0-9_-]{43}\.ics$/);
    expect(link.webcalUrl.startsWith("webcal://")).toBe(true);
    expect(link.googleUrl).toBe(`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(link.webcalUrl)}`);
    const s = await json<CalendarSettings>("GET", "/api/v1/me/calendar", { as: "usr_misbah" });
    expect(s.link.active).toBe(true);
    expect(JSON.stringify(s)).not.toContain(new URL(link.url).pathname);
    const audit = await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.action, "account.calendar_link_created"), eq(schema.auditLog.actorId, "usr_misbah"))).all();
    expect(audit).toHaveLength(1);

    await json("PATCH", "/api/v1/me/calendar", { as: "usr_misbah", body: { logbook: true } });
    const res = await feed(link);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/calendar");
    expect(res.headers.get("cache-control")).toContain("max-age=600");
    const raw = await res.text();
    expect(raw.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(raw.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(raw.replace(/\r\n/g, "")).not.toContain("\n");
    for (const line of raw.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(raw).toContain("BEGIN:VTIMEZONE");
    expect(raw).toContain("RRULE:FREQ=WEEKLY;BYDAY=TH");
  });

  it("lists my meetings, cancelled ones as cancelled, my card deadlines as all-day events", async () => {
    const t = inDays(4);
    const meeting = await json<Meeting>("POST", "/api/v1/meetings", {
      as: "usr_farhan",
      body: { title: "Calendar feed check", ...t, kind: "in-person", place: "Room 2, 3rd floor", entityId: null, inviteeIds: ["usr_misbah"] },
    });
    const t2 = inDays(5);
    const cancelled = await json<Meeting>("POST", "/api/v1/meetings", {
      as: "usr_farhan",
      body: { title: "Cancelled feed check", ...t2, kind: "online", link: "https://meet.google.com/abc-defg-hij", entityId: null, inviteeIds: ["usr_misbah"] },
    });
    await json("POST", `/api/v1/meetings/${cancelled.id}/cancel`, { as: "usr_farhan", body: { reason: "Moved" } });
    const card = await dueCard("prj_scriptor", ["usr_misbah"], 6);

    const text = await feedText(await createLink("usr_misbah"));
    expect(text).toContain(`UID:meeting-${meeting.id}@big-brain`);
    expect(text).toContain("SUMMARY:Calendar feed check");
    expect(text).toContain("LOCATION:Room 2\\, 3rd floor");
    expect(text).toContain(`DTSTART:${t.start.replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`);
    const cancelledEvent = text.split("BEGIN:VEVENT").find((e) => e.includes(`UID:meeting-${cancelled.id}@big-brain`)) ?? "";
    expect(cancelledEvent).toContain("STATUS:CANCELLED");
    expect(text).toContain(`UID:card-${card.id}@big-brain`);
    expect(text).toContain(`SUMMARY:Due: ${card.reference} ${card.title}`);
    expect(text).toContain(`DTSTART;VALUE=DATE:${card.dueOn.replace(/-/g, "")}`);
    expect(text).toContain(`card=${card.reference}`);
  });

  it("resets: the old link stops working at once and the reset is audited", async () => {
    const first = await createLink("usr_nadia");
    const again = await call("POST", "/api/v1/me/calendar/link", { as: "usr_nadia" });
    expect(again.status).toBe(200);
    const second = (await again.json()) as CalendarLink;
    expect((await feed(first)).status).toBe(404);
    expect((await feed(second)).status).toBe(200);
    const audit = await db().select().from(schema.auditLog).where(and(eq(schema.auditLog.action, "account.calendar_link_reset"), eq(schema.auditLog.actorId, "usr_nadia"))).all();
    expect(audit).toHaveLength(1);
  });

  it("answers 404 for unknown and malformed links, without a session", async () => {
    expect((await feed(`https://x.test/api/v1/calendar/${"A".repeat(43)}.ics`)).status).toBe(404);
    expect((await feed("https://x.test/api/v1/calendar/short.ics")).status).toBe(404);
    expect((await feed("https://x.test/api/v1/calendar/not-a-calendar")).status).toBe(404);
  });

  it("reveals only its owner's items, for Member, Admin and Superadmin alike", async () => {
    const t = inDays(7);
    const meeting = await json<Meeting>("POST", "/api/v1/meetings", {
      as: "usr_farhan",
      body: { title: "Only for Misbah", ...t, kind: "in-person", place: "Room 1", entityId: null, inviteeIds: ["usr_misbah"] },
    });
    const card = await dueCard("prj_scriptor", ["usr_misbah"], 8);
    for (const who of ["usr_nadia", "usr_rafi", "usr_tanvir"]) {
      const text = await feedText(await createLink(who));
      expect(text, who).not.toContain(meeting.id);
      expect(text, who).not.toContain(card.id);
    }
    const organiser = await feedText(await createLink("usr_farhan"));
    expect(organiser).toContain(meeting.id);
  });

  it("leaves out the Log Book for people exempt from it, and when switched off", async () => {
    expect(await feedText(await createLink("usr_monir"))).not.toContain("UID:logbook@big-brain");
    const link = await createLink("usr_ayesha");
    expect(await feedText(link)).toContain("UID:logbook@big-brain");
    await json("PATCH", "/api/v1/me/calendar", { as: "usr_ayesha", body: { logbook: false, meetings: false } });
    const text = await feedText(link);
    expect(text).not.toContain("UID:logbook@big-brain");
    expect(text).not.toContain("UID:meeting-");
  });

  it("drops a card in a project the person left", async () => {
    const card = await dueCard("prj_scriptor", ["usr_misbah"], 9);
    const link = await createLink("usr_misbah");
    expect(await feedText(link)).toContain(card.id);
    await db().update(schema.projectMembers).set({ removedAt: Date.now() }).where(and(eq(schema.projectMembers.projectId, "prj_scriptor"), eq(schema.projectMembers.userId, "usr_misbah")));
    expect(await feedText(link)).not.toContain(card.id);
  });

  it("adds every deadline in projects I lead only when that switch is on", async () => {
    const card = await dueCard("prj_scriptor", ["usr_misbah"], 10);
    const lead = await db().select().from(schema.projectMembers).where(and(eq(schema.projectMembers.projectId, "prj_scriptor"), eq(schema.projectMembers.projectRole, "lead"), ne(schema.projectMembers.userId, "usr_misbah"))).get();
    if (!lead) throw new Error("Scriptor has no lead");
    const link = await createLink(lead.userId);
    expect(await feedText(link)).not.toContain(card.id);
    await json("PATCH", "/api/v1/me/calendar", { as: lead.userId, body: { ledProjects: true } });
    expect(await feedText(link)).toContain(card.id);
  });

  it("stops working when the account is deactivated", async () => {
    const link = await createLink("usr_ayesha");
    expect((await feed(link)).status).toBe(200);
    await json("POST", "/api/v1/users/usr_ayesha/deactivate", { as: "usr_tanvir" });
    expect((await feed(link)).status).toBe(404);
    const row = await db().select().from(schema.calendarSettings).where(eq(schema.calendarSettings.userId, "usr_ayesha")).get();
    expect(row?.feedTokenHash).toBeNull();
  });
});
