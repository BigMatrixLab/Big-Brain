import { schema } from "@big-brain/db";
import { dhakaDayKey, dhakaToUtc, logWeekFor } from "@big-brain/shared";
import type { CardDetail, CardSummary, Meeting, MeetingActionItem, Project } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { seeds } from "../src/seed/index";
import { call, db, json, seedModule } from "./helpers";

// Superadmin activity events recorded by the projects, meetings and Log Book modules (feature-plan.md, Notifications).

const DAY = 86_400_000;
const SECRET = "test-cron-secret";

beforeAll(async () => {
  (env as { CRON_SECRET?: string }).CRON_SECRET = SECRET;
  for (const [, seed] of seeds) await seedModule(seed);
});

const rows = async (event: string) => db().select().from(schema.activityEvents).where(eq(schema.activityEvents.event, event)).all();
const count = async (event: string) => (await rows(event)).length;
const lastOf = async (event: string) => (await rows(event)).sort((a, b) => a.createdAt - b.createdAt).at(-1);

function future(days: number) {
  const day = dhakaDayKey(Date.now() + days * DAY);
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return { start: dhakaToUtc(y, m, d, 11).toISOString(), end: dhakaToUtc(y, m, d, 12).toISOString() };
}

const newCard = (title: string, as = "usr_misbah") => json<CardSummary>("POST", "/api/v1/lists/lane_scriptor_1/cards", { as, body: { title }, status: 201 });

describe("activity: projects", () => {
  it("records project_created and project_archived, and nothing for a rejected create", async () => {
    const body = { name: "Activity Atlas", entityIds: ["solutions"], leadId: "usr_misbah", memberIds: ["usr_karim"] };
    const before = await count("projects.project_created");
    expect((await call("POST", "/api/v1/projects", { as: "usr_misbah", body })).status).toBe(403);
    expect(await count("projects.project_created")).toBe(before);
    const made = await json<Project>("POST", "/api/v1/projects", { as: "usr_farhan", body, status: 201 });
    const created = await lastOf("projects.project_created");
    expect(created).toMatchObject({ actorId: "usr_farhan", text: "created the project Activity Atlas", place: "Activity Atlas", link: `/projects/view/?id=${made.id}` });

    expect((await call("POST", `/api/v1/projects/${made.id}/archive`, { as: "usr_nadia" })).status).toBeGreaterThanOrEqual(403);
    expect(await count("projects.project_archived")).toBe(0);
    await json("POST", `/api/v1/projects/${made.id}/archive`, { as: "usr_farhan" });
    expect(await lastOf("projects.project_archived")).toMatchObject({ actorId: "usr_farhan", text: "archived the project Activity Atlas", place: "Activity Atlas" });
  });

  it("records member_added and member_removed", async () => {
    expect((await call("POST", "/api/v1/projects/prj_monsoon/members", { as: "usr_nadia", body: { personId: "usr_karim" } })).status).toBe(403);
    expect(await count("projects.member_added")).toBe(0);
    await json("POST", "/api/v1/projects/prj_monsoon/members", { as: "usr_ayesha", body: { personId: "usr_karim", role: "member" }, status: 201 });
    const added = await lastOf("projects.member_added");
    expect(added?.actorId).toBe("usr_ayesha");
    expect(added?.text).toMatch(/^added .+ to .+$/);
    expect(added?.text).not.toContain("usr_");
    await json("DELETE", "/api/v1/projects/prj_monsoon/members/usr_karim", { as: "usr_ayesha" });
    const removed = await lastOf("projects.member_removed");
    expect(removed?.actorId).toBe("usr_ayesha");
    expect(removed?.text).toMatch(/^removed .+ from .+$/);
  });

  it("records card_created for a project member, not for an outsider", async () => {
    expect((await call("POST", "/api/v1/lists/lane_scriptor_1/cards", { as: "usr_nadia", body: { title: "Sneaky" } })).status).toBe(403);
    expect(await count("projects.card_created")).toBe(0);
    await newCard("Login page");
    const row = await lastOf("projects.card_created");
    expect(row).toMatchObject({ actorId: "usr_misbah", text: "created the card Login page" });
    expect(row?.link).toContain("/projects/board/?id=prj_scriptor");
  });

  it("records card_assigned, only for added people", async () => {
    const card = await newCard("Assign me");
    await json("PATCH", `/api/v1/cards/${card.id}`, { as: "usr_misbah", body: { title: "Assign me" } });
    expect(await count("projects.card_assigned")).toBe(0);
    await json<CardDetail>("PATCH", `/api/v1/cards/${card.id}`, { as: "usr_farhan", body: { assigneeIds: ["usr_misbah"] } });
    expect(await lastOf("projects.card_assigned")).toMatchObject({ actorId: "usr_farhan", text: "assigned Assign me to Misbah Khan" });
    expect((await call("PATCH", `/api/v1/cards/${card.id}`, { as: "usr_nadia", body: { assigneeIds: ["usr_nadia"] } })).status).toBe(403);
    expect(await count("projects.card_assigned")).toBe(1);
  });

  it("records card_done only when a card moves into a done lane", async () => {
    const card = await newCard("Finish me");
    await json("POST", `/api/v1/cards/${card.id}/move`, { as: "usr_misbah", body: { listId: "lane_scriptor_2", position: 0 } });
    expect(await count("projects.card_done")).toBe(0);
    expect((await call("POST", `/api/v1/cards/${card.id}/move`, { as: "usr_nadia", body: { listId: "lane_scriptor_4", position: 0 } })).status).toBe(403);
    expect(await count("projects.card_done")).toBe(0);
    await json("POST", `/api/v1/cards/${card.id}/move`, { as: "usr_misbah", body: { listId: "lane_scriptor_4", position: 0 } });
    expect(await lastOf("projects.card_done")).toMatchObject({ actorId: "usr_misbah", text: "moved Finish me to Done", place: "Scriptor" });
  });

  it("records card_comment without the comment text, and card_file_attached", async () => {
    const card = await newCard("Discuss me");
    expect((await call("POST", `/api/v1/cards/${card.id}/comments`, { as: "usr_nadia", body: { text: "nope" } })).status).toBe(403);
    expect(await count("projects.card_comment")).toBe(0);
    await json("POST", `/api/v1/cards/${card.id}/comments`, { as: "usr_misbah", body: { text: "A secret remark" }, status: 201 });
    const comment = await lastOf("projects.card_comment");
    expect(comment).toMatchObject({ actorId: "usr_misbah", text: "commented on Discuss me" });
    expect(JSON.stringify(comment)).not.toContain("secret");

    expect((await call("POST", `/api/v1/cards/${card.id}/attachments`, { as: "usr_nadia", body: { name: "x.pdf", sizeBytes: 10, mimeType: "application/pdf" } })).status).toBe(403);
    expect(await count("projects.card_file_attached")).toBe(0);
    await json("POST", `/api/v1/cards/${card.id}/attachments`, { as: "usr_misbah", body: { name: "design.pdf", sizeBytes: 1024, mimeType: "application/pdf" }, status: 201 });
    expect(await lastOf("projects.card_file_attached")).toMatchObject({ actorId: "usr_misbah", text: "attached design.pdf to Discuss me" });
  });

  it("records card_overdue from the daily job with no actor, once per card", async () => {
    const yesterday = dhakaDayKey(Date.now() - DAY);
    const card = await newCard("Late card");
    await json("PATCH", `/api/v1/cards/${card.id}`, { as: "usr_misbah", body: { dueOn: yesterday } });
    const run = () => call("POST", "/api/internal/jobs/card-due?force=1", { headers: { "x-cron-secret": SECRET } });
    expect((await run()).status).toBe(200);
    const hits = (await rows("projects.card_overdue")).filter((r) => r.text.startsWith("Late card is overdue"));
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ actorId: null, place: "Scriptor" });
  });
});

describe("activity: meetings", () => {
  async function make(title: string): Promise<Meeting> {
    const t = future(5);
    return json<Meeting>("POST", "/api/v1/projects/prj_scriptor/meetings", {
      as: "usr_farhan",
      body: { title, start: t.start, end: t.end, kind: "in-person", place: "Room", inviteeIds: ["usr_misbah"] },
    });
  }

  it("records scheduled, changed and cancelled, none on a refusal", async () => {
    const t = future(5);
    const bad = { title: "Nope", start: t.start, end: t.end, kind: "in-person", place: "Room", inviteeIds: ["usr_misbah"] };
    expect((await call("POST", "/api/v1/projects/prj_scriptor/meetings", { as: "usr_nadia", body: bad })).status).toBeGreaterThanOrEqual(400);
    expect(await count("meetings.scheduled")).toBe(0);

    const m = await make("Weekly sync");
    const scheduled = await lastOf("meetings.scheduled");
    expect(scheduled).toMatchObject({ actorId: "usr_farhan", place: "Weekly sync", link: `/meetings/view/?id=${m.id}` });
    expect(scheduled?.text).toMatch(/^scheduled Weekly sync for \w{3} \d{1,2} \w{3} \d{4}, /);

    expect((await call("PATCH", `/api/v1/meetings/${m.id}`, { as: "usr_nadia", body: { title: "Hijack" } })).status).toBe(403);
    expect(await count("meetings.changed")).toBe(0);
    await json("PATCH", `/api/v1/meetings/${m.id}`, { as: "usr_farhan", body: { title: "Weekly sync v2" } });
    expect(await lastOf("meetings.changed")).toMatchObject({ actorId: "usr_farhan", place: "Weekly sync v2" });

    expect((await call("POST", `/api/v1/meetings/${m.id}/cancel`, { as: "usr_nadia", body: {} })).status).toBe(403);
    expect(await count("meetings.cancelled")).toBe(0);
    await json("POST", `/api/v1/meetings/${m.id}/cancel`, { as: "usr_farhan", body: { reason: "Private reason" } });
    const cancelled = await lastOf("meetings.cancelled");
    expect(cancelled).toMatchObject({ actorId: "usr_farhan", place: "Weekly sync v2" });
    expect(JSON.stringify(cancelled)).not.toContain("Private reason");
  });

  it("records action_item_to_card for one item and for all", async () => {
    const m = await make("Cards meeting");
    const item = await json<MeetingActionItem>("POST", `/api/v1/meetings/${m.id}/action-items`, { as: "usr_farhan", body: { text: "Draft the plan" } });
    await json("POST", `/api/v1/meetings/${m.id}/action-items`, { as: "usr_farhan", body: { text: "Book the room" } });
    await json("POST", `/api/v1/meetings/${m.id}/action-items`, { as: "usr_farhan", body: { text: "Send notes" } });
    expect((await call("POST", `/api/v1/meetings/${m.id}/action-items/${item.id}/card`, { as: "usr_nadia" })).status).toBeGreaterThanOrEqual(403);
    expect(await count("meetings.action_item_to_card")).toBe(0);
    await json("POST", `/api/v1/meetings/${m.id}/action-items/${item.id}/card`, { as: "usr_farhan", status: 201 });
    expect(await lastOf("meetings.action_item_to_card")).toMatchObject({ actorId: "usr_farhan", text: "turned the action item Draft the plan into a card", place: "Cards meeting" });
    await json("POST", `/api/v1/meetings/${m.id}/action-items/cards`, { as: "usr_farhan", status: 201 });
    expect(await lastOf("meetings.action_item_to_card")).toMatchObject({ text: "turned 2 action items into cards" });
    expect(await count("meetings.action_item_to_card")).toBe(2);
  });
});

describe("activity: log book", () => {
  const lines = (...texts: string[]) => texts.map((text, i) => ({ id: `t${i}`, text }));

  it("records entry_submitted and entry_late together for a late week, nothing for a draft", async () => {
    await json("PUT", "/api/v1/me/logbook/2026-10-25", { as: "usr_misbah", body: { lines: lines("Draft"), submit: false } });
    expect(await count("logbook.entry_submitted")).toBe(0);
    expect(await count("logbook.entry_late")).toBe(0);
    await json("PUT", "/api/v1/me/logbook/2026-10-25", { as: "usr_misbah", body: { lines: lines("Done a thing"), submit: true } });
    const submitted = await lastOf("logbook.entry_submitted");
    const late = await lastOf("logbook.entry_late");
    expect(submitted).toMatchObject({ actorId: "usr_misbah", place: "Log Book" });
    expect(submitted?.text).toMatch(/^submitted the Log Book entry for the week of Sun 25 Oct 2026$/);
    expect(late).toMatchObject({ actorId: "usr_misbah", place: "Log Book" });
    expect(late?.text).toMatch(/for the week of Sun 25 Oct 2026 late$/);
    expect(JSON.stringify(submitted)).not.toContain("Done a thing");
  });

  it("records entry_edited for an edit after submitting, and refuses a second submit without a row", async () => {
    const week = "2026-11-08";
    await json("PUT", `/api/v1/me/logbook/${week}`, { as: "usr_nadia", body: { lines: lines("One"), submit: true } });
    const before = await count("logbook.entry_edited");
    expect((await call("PUT", `/api/v1/me/logbook/${week}`, { as: "usr_nadia", body: { lines: lines("One"), submit: true } })).status).toBe(409);
    expect(await count("logbook.entry_submitted")).toBeGreaterThanOrEqual(1);
    await json("PUT", `/api/v1/me/logbook/${week}`, { as: "usr_nadia", body: { lines: lines("One", "Two"), submit: false } });
    expect(await count("logbook.entry_edited")).toBe(before + 1);
    expect(await lastOf("logbook.entry_edited")).toMatchObject({ actorId: "usr_nadia", text: "edited the Log Book entry for the week of Sun 8 Nov 2026 after submitting", place: "Log Book" });
  });

  it("records an on-time entry_submitted without entry_late", async () => {
    const week = logWeekFor(Date.now());
    if (Date.now() > week.end.getTime()) return; // The current week is already over today, so a submit would be late.
    const late = await count("logbook.entry_late");
    await json("PUT", `/api/v1/me/logbook/${week.id}`, { as: "usr_ayesha", body: { lines: lines("On time"), submit: true } });
    expect(await count("logbook.entry_late")).toBe(late);
    expect((await rows("logbook.entry_submitted")).some((r) => r.actorId === "usr_ayesha")).toBe(true);
  });

  it("records friday_missing from the reminder job with no actor", async () => {
    expect(await count("logbook.friday_missing")).toBe(0);
    const res = await call("POST", "/api/internal/jobs/logbook-reminder", { headers: { "x-cron-secret": SECRET } });
    const out = (await res.json()) as { people: number };
    expect(out.people).toBeGreaterThan(0);
    const row = await lastOf("logbook.friday_missing");
    expect(row?.actorId).toBeNull();
    expect(row?.text).toMatch(new RegExp(`^listed ${out.people} (people|person) with missing Log Book entries for the week of `));
    // A second run finds nothing new, so it records nothing.
    await call("POST", "/api/internal/jobs/logbook-reminder", { headers: { "x-cron-secret": SECRET } });
    expect(await count("logbook.friday_missing")).toBe(1);
  });
});
