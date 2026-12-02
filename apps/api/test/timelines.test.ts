import { schema } from "@big-brain/db";
import type { TimelineEvent, TimelinePage } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seeds } from "../src/seed/index";
import { call, db, json, seedModule } from "./helpers";

// The activity timelines (docs/01-product/connected-plan.md, Phase 4): GET /v1/people/:id/timeline and
// GET /v1/projects/:id/timeline. Each source keeps the audience of the matching tab. Target person is Nadia
// (Monsoon and Bangla NLP). Superadmin usr_tanvir, Admin usr_rafi, Lead usr_ayesha (Monsoon only), plain Member usr_misbah.
// The test adds its own rows (ids start "tl_") at fixed times, so counts and ties do not depend on the demo data.

const TANVIR = "usr_tanvir";
const RAFI = "usr_rafi";
const AYESHA = "usr_ayesha";
const MISBAH = "usr_misbah";
const NADIA = "usr_nadia";
const T0 = Date.parse("2030-01-01T00:00:00Z");

const person = (as: string, query = "", id = NADIA) => call("GET", `/api/v1/people/${id}/timeline${query}`, { as });
const personPage = (as: string, query = "", id = NADIA) => json<TimelinePage>("GET", `/api/v1/people/${id}/timeline${query}`, { as });
const projectPage = (as: string, query = "", id = "prj_monsoon") => json<TimelinePage>("GET", `/api/v1/projects/${id}/timeline${query}`, { as });
const summaries = (page: TimelinePage, kind: TimelineEvent["kind"]) => page.events.filter((e) => e.kind === kind).map((e) => e.summary);

beforeAll(async () => {
  for (const [, seed] of seeds) await seedModule(seed);
  const d = db();
  // Cards: Nadia acted in Monsoon (Ayesha is a member) and in Bangla NLP (Ayesha is not).
  await d.insert(schema.cardHistory).values([
    { id: "tl_card_m", projectId: "prj_monsoon", cardId: null, actorId: NADIA, kind: "member_added", summary: "TL-monsoon-event", at: T0 + 1000 },
    { id: "tl_card_b", projectId: "prj_bangla_nlp", cardId: null, actorId: NADIA, kind: "member_added", summary: "TL-bangla-event", at: T0 + 2000 },
    { id: "tl_card_rm", projectId: "prj_monsoon", cardId: null, actorId: RAFI, kind: "member_added", summary: "TL-rafi-monsoon", at: T0 + 1500 },
    { id: "tl_card_rs", projectId: "prj_scriptor", cardId: null, actorId: RAFI, kind: "member_added", summary: "TL-rafi-scriptor", at: T0 + 2500 },
  ]);
  // Finance: two requests, one soft-deleted. Tied times with the card row above test the cursor across sources.
  await d.insert(schema.expenseRequests).values([
    { id: "tl_req", reference: "EXP-TL-1", requesterId: NADIA, entityId: "lab", amountPoisha: 12_345, purpose: "TL purpose", spentOn: "2030-01-01", projectId: "prj_monsoon", status: "approved", submittedAt: T0 },
    { id: "tl_req_gone", reference: "EXP-TL-2", requesterId: NADIA, entityId: "lab", amountPoisha: 500, purpose: "TL gone", spentOn: "2030-01-01", projectId: "prj_monsoon", status: "pending", submittedAt: T0, deletedAt: T0, deletedBy: TANVIR },
  ]);
  await d.insert(schema.expenseRequestHistory).values([
    { id: "tl_eh_1", expenseRequestId: "tl_req", action: "submitted", actorId: NADIA, at: T0 + 1000 },
    { id: "tl_eh_2", expenseRequestId: "tl_req", action: "approved", actorId: TANVIR, at: T0 + 3000 },
    { id: "tl_eh_3", expenseRequestId: "tl_req_gone", action: "submitted", actorId: NADIA, at: T0 + 4000 },
  ]);
  // Audit: a line about Nadia.
  await d.insert(schema.auditLog).values({ id: "tl_audit", actorId: TANVIR, action: "person.profile_edited", targetType: "person", targetId: NADIA, targetLabel: "Nadia Karim", details: "Changed title", createdAt: T0 + 9000 });
  // Leave: one live request and one soft-deleted.
  const leave = { typeId: "annual", halfDays: 2, reason: "TL", status: "approved" as const, createdAt: T0, updatedAt: T0 };
  await d.insert(schema.leaveRequests).values([
    { id: "tl_leave", userId: NADIA, startOn: "2030-01-10", endOn: "2030-01-11", ...leave },
    { id: "tl_leave_gone", userId: NADIA, startOn: "2030-02-10", endOn: "2030-02-10", ...leave, deletedAt: T0 },
  ]);
  await d.insert(schema.leaveRequestHistory).values([
    { id: "tl_lh_1", requestId: "tl_leave", action: "requested", changedBy: NADIA, changedAt: T0 + 5000 },
    { id: "tl_lh_2", requestId: "tl_leave_gone", action: "requested", changedBy: NADIA, changedAt: T0 + 6000 },
  ]);
  // Documents: one issued to Nadia, one soft-deleted.
  const doc = { documentTypeId: "dty_tl", data: {}, status: "issued" as const, createdAt: T0, updatedAt: T0 };
  await d.insert(schema.documents).values([
    { id: "tl_doc", subjectUserId: NADIA, referenceNo: "TL/DOC/1", ...doc },
    { id: "tl_doc_gone", subjectUserId: NADIA, referenceNo: "TL/DOC/2", ...doc, deletedAt: T0 },
  ]);
  await d.insert(schema.documentHistory).values([
    { id: "tl_dh_1", documentId: "tl_doc", action: "issued", actorId: TANVIR, at: T0 + 7000 },
    { id: "tl_dh_2", documentId: "tl_doc", action: "draft_saved", actorId: TANVIR, at: T0 + 7500 },
    { id: "tl_dh_3", documentId: "tl_doc_gone", action: "issued", actorId: TANVIR, at: T0 + 8000 },
  ]);
});

describe("person timeline", () => {
  it("needs a session, and is not_found for someone who may not open the profile", async () => {
    expect((await call("GET", `/api/v1/people/${NADIA}/timeline`)).status).toBe(401);
    expect((await person(MISBAH)).status).toBe(404);
    expect((await person(TANVIR, "", "usr_missing")).status).toBe(404);
  });

  it("gives a Superadmin card, finance, leave and document events, newest first, without soft-deleted rows", async () => {
    const page = await personPage(TANVIR, "?limit=100");
    expect(summaries(page, "finance")).toEqual(expect.arrayContaining(["submitted expense request EXP-TL-1", "approved expense request EXP-TL-1"]));
    expect(summaries(page, "leave")).toContain("requested leave for Thu 10 Jan to Fri 11 Jan");
    expect(summaries(page, "document")).toContain("issued document TL/DOC/1");
    expect(summaries(page, "card")).toEqual(expect.arrayContaining(["TL-monsoon-event", "TL-bangla-event"]));
    const text = JSON.stringify(page);
    expect(text).not.toContain("EXP-TL-2");
    expect(text).not.toContain("TL/DOC/2");
    expect(text).not.toContain("Wed 10 Feb");
    const at = page.events.map((e) => Date.parse(e.at));
    expect([...at].sort((a, b) => b - a)).toEqual(at);
    expect(page.events.find((e) => e.summary.startsWith("approved expense"))?.actor?.id).toBe(TANVIR);
    // No amounts in the summaries.
    expect(text).not.toContain("12345");
    expect(text).not.toContain("123.45");
  });

  it("gives the person their own finance, leave and document events", async () => {
    const page = await personPage(NADIA, "?limit=100");
    expect(summaries(page, "finance")).toEqual(expect.arrayContaining(["submitted expense request EXP-TL-1", "approved expense request EXP-TL-1"]));
    expect(summaries(page, "leave")).toContain("requested leave for Thu 10 Jan to Fri 11 Jan");
    expect(summaries(page, "document")).toContain("issued document TL/DOC/1");
    expect(page.events.some((e) => e.kind === "audit")).toBe(false);
  });

  it("shows an Admin card events only: no finance, leave, document, funding call or audit lines of someone else", async () => {
    const page = await personPage(RAFI, "?limit=100");
    expect(page.events.length).toBeGreaterThan(0);
    expect([...new Set(page.events.map((e) => e.kind))]).toEqual(["card"]);
    expect(summaries(page, "card")).toEqual(expect.arrayContaining(["TL-monsoon-event", "TL-bangla-event"]));
  });

  it("shows a project Lead only card events in projects they share with the person", async () => {
    // Ayesha leads Monsoon; Rafi is in Monsoon and Scriptor, and she is not in Scriptor.
    const page = await personPage(AYESHA, "?limit=100", RAFI);
    expect([...new Set(page.events.map((e) => e.kind))]).toEqual(["card"]);
    const text = summaries(page, "card");
    expect(text).toContain("TL-rafi-monsoon");
    expect(text).not.toContain("TL-rafi-scriptor");
    expect(summaries(await personPage(TANVIR, "?limit=100", RAFI), "card")).toEqual(expect.arrayContaining(["TL-rafi-monsoon", "TL-rafi-scriptor"]));
  });

  it("adds audit lines for a Superadmin only", async () => {
    const audits = (page: TimelinePage) => summaries(page, "audit");
    expect(audits(await personPage(TANVIR, "?limit=100"))).toEqual(["changed title"]);
    expect(audits(await personPage(RAFI, "?limit=100"))).toEqual([]);
    expect(audits(await personPage(NADIA, "?limit=100"))).toEqual([]);
  });

  it("rejects a bad cursor or limit with invalid_input", async () => {
    expect((await person(TANVIR, "?before=not-a-cursor")).status).toBe(400);
    expect((await person(TANVIR, "?limit=0")).status).toBe(400);
    expect((await person(TANVIR, "?limit=101")).status).toBe(400);
  });
});

describe("project timeline", () => {
  it("needs a session; an outsider gets 403 and a missing project 404", async () => {
    expect((await call("GET", "/api/v1/projects/prj_monsoon/timeline")).status).toBe(401);
    expect((await call("GET", "/api/v1/projects/prj_monsoon/timeline", { as: MISBAH })).status).toBe(403);
    expect((await call("GET", "/api/v1/projects/prj_missing/timeline", { as: TANVIR })).status).toBe(404);
  });

  it("gives members and Admins card events only", async () => {
    for (const as of [AYESHA, NADIA, RAFI]) {
      const page = await projectPage(as, "?limit=100");
      expect(summaries(page, "card"), as).toContain("TL-monsoon-event");
      expect([...new Set(page.events.map((e) => e.kind))], as).toEqual(["card"]);
    }
  });

  it("adds the project's expense requests and fund events for a Superadmin, never soft-deleted ones", async () => {
    const page = await projectPage(TANVIR, "?limit=100");
    expect(summaries(page, "finance")).toEqual(expect.arrayContaining(["submitted expense request EXP-TL-1", "approved expense request EXP-TL-1"]));
    expect(JSON.stringify(page)).not.toContain("EXP-TL-2");
    expect(page.events.every((e) => e.id.includes(":"))).toBe(true);
  });

  it("pages with a cursor: no duplicates and no gaps across pages, ties included", async () => {
    const all = await projectPage(TANVIR, "?limit=100");
    expect(all.nextCursor).toBeNull();
    expect(all.events.length).toBeGreaterThan(5);
    // Page size 2 walks the whole list; two rows share the same millisecond (card and expense at T0 + 1000).
    const walked: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const next: TimelinePage = await projectPage(TANVIR, `?limit=2${cursor ? `&before=${encodeURIComponent(cursor)}` : ""}`);
      expect(next.events.length).toBeLessThanOrEqual(2);
      walked.push(...next.events.map((e) => e.id));
      cursor = next.nextCursor;
      pages += 1;
    } while (cursor && pages < 100);
    expect(walked).toEqual(all.events.map((e) => e.id));
    expect(new Set(walked).size).toBe(walked.length);
    const first = await projectPage(TANVIR, `?limit=${all.events.length - 1}`);
    expect(first.nextCursor).not.toBeNull();
    const second = await projectPage(TANVIR, `?limit=${all.events.length - 1}&before=${encodeURIComponent(first.nextCursor ?? "")}`);
    expect([...first.events, ...second.events].map((e) => e.id)).toEqual(all.events.map((e) => e.id));
    expect(second.nextCursor).toBeNull();
  });

  it("pages a person timeline the same way", async () => {
    const all = await personPage(TANVIR, "?limit=100");
    const first = await personPage(TANVIR, "?limit=3");
    expect(first.events.map((e) => e.id)).toEqual(all.events.slice(0, 3).map((e) => e.id));
    const second = await personPage(TANVIR, `?limit=3&before=${encodeURIComponent(first.nextCursor ?? "")}`);
    expect(second.events.map((e) => e.id)).toEqual(all.events.slice(3, 6).map((e) => e.id));
  });

  it("excludes events of a soft-deleted row once it is deleted", async () => {
    const before = await projectPage(TANVIR, "?limit=100");
    expect(JSON.stringify(before)).toContain("EXP-TL-1");
    await db().update(schema.expenseRequests).set({ deletedAt: T0 }).where(eq(schema.expenseRequests.id, "tl_req"));
    const after = await projectPage(TANVIR, "?limit=100");
    expect(JSON.stringify(after)).not.toContain("EXP-TL-1");
    await db().update(schema.expenseRequests).set({ deletedAt: null }).where(eq(schema.expenseRequests.id, "tl_req"));
  });
});
