import { env } from "cloudflare:test";
import { schema } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import type { DocumentRecord, FundOpportunity, LibraryDocument } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { newId } from "../src/lib/ids";
import { clock } from "../src/modules/finance/rules";
import { seeds } from "../src/seed/index";
import { call, db, json, seedModule } from "./helpers";

// Superadmin activity events from the fund tracker, documents (with the library) and chat modules.

const SECRET = "test-cron-secret";
const TANVIR = "usr_tanvir";
const FARHAN = "usr_farhan";
const MISBAH = "usr_misbah";
const DAY = 86_400_000;

beforeAll(async () => {
  (env as { CRON_SECRET?: string }).CRON_SECRET = SECRET;
  clock.now = () => Date.now();
  for (const [, seed] of seeds) await seedModule(seed);
});

const rows = (event: string) => db().select().from(schema.activityEvents).where(eq(schema.activityEvents.event, event)).all();
const total = async () => (await db().select().from(schema.activityEvents).all()).length;
const lastOf = async (event: string) => (await rows(event)).sort((a, b) => a.createdAt - b.createdAt).at(-1);

const card = { title: "Speech data for Bangla ASR", funder: "Open data trust", type: "grant", entityId: "solutions", amountPoisha: 3_00_000_00, closesOn: dhakaDayKey(Date.now() + 40 * DAY), ownerId: "usr_rafi" };

describe("fund tracker activity", () => {
  it("records an added call and who it was assigned to, nothing when forbidden or invalid", async () => {
    const before = await total();
    expect((await call("POST", "/api/v1/fund-opportunities", { as: FARHAN, body: card })).status).toBe(403);
    expect((await call("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: { ...card, ownerId: "usr_nobody" } })).status).toBe(400);
    expect(await total()).toBe(before);

    const made = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: card });
    expect(await lastOf("fund_tracker.opportunity_added")).toMatchObject({ actorId: TANVIR, text: "added the funding call Speech data for Bangla ASR", link: `/fund-tracker/?card=${made.id}` });
    expect(await lastOf("fund_tracker.person_assigned")).toMatchObject({ actorId: TANVIR, text: expect.stringMatching(/^assigned .+ to Speech data for Bangla ASR$/) });
  });

  it("records person_assigned on an edit that adds someone, not on an edit that does not", async () => {
    const made = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: { ...card, title: "Edit me", ownerId: null } });
    const count = (await rows("fund_tracker.person_assigned")).length;
    await json("PATCH", `/api/v1/fund-opportunities/${made.id}`, { as: TANVIR, body: { ...card, title: "Edit me", ownerId: null, notes: "no one new" } });
    expect(await rows("fund_tracker.person_assigned")).toHaveLength(count);
    await json("PATCH", `/api/v1/fund-opportunities/${made.id}`, { as: TANVIR, body: { ...card, title: "Edit me", ownerId: null, assigneeIds: ["usr_farhan"] } });
    const row = await lastOf("fund_tracker.person_assigned");
    expect(await rows("fund_tracker.person_assigned")).toHaveLength(count + 1);
    expect(row).toMatchObject({ actorId: TANVIR, text: expect.stringContaining(" to Edit me") });
    expect((await call("PATCH", `/api/v1/fund-opportunities/${made.id}`, { as: MISBAH, body: card })).status).toBe(403);
  });

  it("records a stage change, and an application when it moves to Applied", async () => {
    const made = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: { ...card, title: "Move me" } });
    const before = await total();
    expect((await call("POST", `/api/v1/fund-opportunities/${made.id}/move`, { as: FARHAN, body: { stage: "applying" } })).status).toBe(403);
    expect((await call("POST", `/api/v1/fund-opportunities/${made.id}/move`, { as: TANVIR, body: { stage: "nowhere" } })).status).toBe(400);
    expect(await total()).toBe(before);

    await json("POST", `/api/v1/fund-opportunities/${made.id}/move`, { as: TANVIR, body: { stage: "applying" } });
    expect(await lastOf("fund_tracker.stage_changed")).toMatchObject({ actorId: TANVIR, text: "moved Move me to Applying" });
    const submitted = (await rows("fund_tracker.application_submitted")).length;
    await json("POST", `/api/v1/fund-opportunities/${made.id}/move`, { as: TANVIR, body: { stage: "applied" } });
    expect(await lastOf("fund_tracker.stage_changed")).toMatchObject({ text: "moved Move me to Applied" });
    expect(await rows("fund_tracker.application_submitted")).toHaveLength(submitted + 1);
    expect(await lastOf("fund_tracker.application_submitted")).toMatchObject({ actorId: TANVIR, text: "submitted the application for Move me" });
    // A move inside the same lane is not a stage change.
    const stages = (await rows("fund_tracker.stage_changed")).length;
    await json("POST", `/api/v1/fund-opportunities/${made.id}/move`, { as: TANVIR, body: { stage: "applied", index: 0 } });
    expect(await rows("fund_tracker.stage_changed")).toHaveLength(stages);
  });

  it("records an approval that opens a fund, and nothing when it is refused", async () => {
    const made = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: { ...card, title: "Approve me" } });
    const before = await total();
    const body = { totalPoisha: 3_00_000_00, startsOn: "2026-12-01", endsOn: "2027-11-30", name: "ODC" };
    expect((await call("POST", `/api/v1/fund-opportunities/${made.id}/approve`, { as: FARHAN, body })).status).toBe(403);
    expect((await call("POST", `/api/v1/fund-opportunities/${made.id}/approve`, { as: TANVIR, body: { ...body, totalPoisha: -1 } })).status).toBe(400);
    expect(await total()).toBe(before);
    await json("POST", `/api/v1/fund-opportunities/${made.id}/approve`, { as: TANVIR, body });
    expect(await lastOf("fund_tracker.fund_opened")).toMatchObject({ actorId: TANVIR, text: "approved Approve me and opened the fund ODC", link: expect.stringMatching(/^\/finance\/fund\/\?id=/) });
  });

  it("records the 7 day deadline from the job with no actor, once", async () => {
    const closing = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: { ...card, title: "Closing in five days", closesOn: dhakaDayKey(Date.now() + 5 * DAY) } });
    const run = () => call("POST", "/api/internal/jobs/fund-deadlines?force=1", { headers: { "x-cron-secret": SECRET } });
    expect((await run()).status).toBe(200);
    const mine = (await rows("fund_tracker.deadline_soon")).filter((r) => r.link === `/fund-tracker/?card=${closing.id}`);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ actorId: null, text: "Closing in five days closes in 5 days" });
    expect((await run()).status).toBe(200);
    expect((await rows("fund_tracker.deadline_soon")).filter((r) => r.link === `/fund-tracker/?card=${closing.id}`)).toHaveLength(1);
  });
});

async function makeFile(uploadedBy = FARHAN): Promise<string> {
  const id = newId("fil");
  await db().insert(schema.files).values({ id, r2Key: `library/${id}`, filename: "nda.pdf", contentType: "application/pdf", sizeBytes: 1234, ownerModule: "library", uploadedBy, createdAt: Date.now(), confirmedAt: Date.now() });
  return id;
}

describe("documents activity", () => {
  it("records an issued document with its reference, and nothing for a draft or a refusal", async () => {
    const fields = { position: "Software Developer", joiningDate: "2025-03-02", monthlySalary: 75_000_00, purpose: "Visa application" };
    const draft = await json<DocumentRecord>("POST", "/api/v1/documents", { as: FARHAN, body: { typeId: "salary-certificate", entityId: "solutions", personId: MISBAH, fields } });
    const before = await total();
    expect((await call("POST", `/api/v1/documents/${draft.id}/issue`, { as: MISBAH, body: { fields } })).status).toBe(403);
    expect(await total()).toBe(before);
    const issued = await json<DocumentRecord>("POST", `/api/v1/documents/${draft.id}/issue`, { as: FARHAN, body: { fields } });
    const row = await lastOf("documents.issued");
    expect(row).toMatchObject({ actorId: FARHAN, text: expect.stringContaining(issued.referenceNumber as string), link: `/documents/hub/?id=${draft.id}` });
    expect(row?.text).toMatch(/^issued the .+ to .+$/);
    expect(row?.text).not.toContain("75");
    // A second issue is refused and records nothing.
    const after = await total();
    expect((await call("POST", `/api/v1/documents/${draft.id}/issue`, { as: FARHAN, body: { fields } })).status).toBe(409);
    expect(await total()).toBe(after);
  });

  it("records a file added to a person's folder, with the kind and no file title", async () => {
    const body = { title: "Secret passport scan", kind: "cv", fileName: "cv.pdf", size: 1200, mimeType: "application/pdf" };
    await json("POST", "/api/v1/me/documents/uploads", { as: "usr_nadia", body });
    const row = await lastOf("documents.person_file_uploaded");
    expect(row).toMatchObject({ actorId: "usr_nadia" });
    expect(row?.text).toMatch(/^uploaded a CV to .+'s folder$/);
    expect(row?.text).not.toContain("Secret");
    const before = await total();
    expect((await call("POST", "/api/v1/me/documents/uploads", { as: "usr_nadia", body: { ...body, kind: "nope" } })).status).toBe(400);
    expect(await total()).toBe(before);
  });

  it("records a library document added, a new version and an archive (not a restore)", async () => {
    const before = await total();
    const fileId = await makeFile();
    const mk = { title: "NDA with Pathao Ltd", categoryId: "lcat_contract", entityScope: "solutions", fileId };
    expect((await call("POST", "/api/v1/library", { as: MISBAH, body: mk })).status).toBe(403);
    expect((await call("POST", "/api/v1/library", { as: FARHAN, body: { ...mk, categoryId: "lcat_missing" } })).status).toBe(400);
    expect(await total()).toBe(before);

    const doc = await json<LibraryDocument>("POST", "/api/v1/library", { as: FARHAN, status: 201, body: mk });
    expect(await lastOf("documents.library_added")).toMatchObject({ actorId: FARHAN, text: "added NDA with Pathao Ltd to the library", link: `/documents/library/?doc=${doc.id}` });

    const afterAdd = await total();
    expect((await call("POST", `/api/v1/library/${doc.id}/versions`, { as: MISBAH, body: { fileId: await makeFile() } })).status).toBe(403);
    expect(await total()).toBe(afterAdd);
    await json("POST", `/api/v1/library/${doc.id}/versions`, { as: FARHAN, status: 201, body: { fileId: await makeFile() } });
    expect(await lastOf("documents.library_version")).toMatchObject({ actorId: FARHAN, text: "uploaded version 2 of NDA with Pathao Ltd" });

    expect((await call("POST", `/api/v1/library/${doc.id}/archive`, { as: MISBAH })).status).toBe(403);
    await json("POST", `/api/v1/library/${doc.id}/archive`, { as: FARHAN });
    expect(await lastOf("documents.library_archived")).toMatchObject({ actorId: FARHAN, text: "archived NDA with Pathao Ltd in the library" });
    const archived = (await rows("documents.library_archived")).length;
    expect((await call("POST", `/api/v1/library/${doc.id}/archive`, { as: FARHAN })).status).toBe(409);
    await json("POST", `/api/v1/library/${doc.id}/restore`, { as: FARHAN });
    expect(await rows("documents.library_archived")).toHaveLength(archived);
  });
});

describe("chat activity", () => {
  it("records a channel created and archived, never a message", async () => {
    const before = await total();
    expect((await call("POST", "/api/v1/conversations", { as: MISBAH, body: { kind: "channel", name: "lab-watercooler", private: false, memberIds: [] } })).status).toBe(403);
    expect(await total()).toBe(before);

    const made = await json<{ id: string }>("POST", "/api/v1/conversations", { as: TANVIR, body: { kind: "channel", name: "lab-watercooler", private: false, memberIds: [] } });
    expect(await lastOf("chat.channel_created")).toMatchObject({ actorId: TANVIR, text: "created the channel #lab-watercooler", link: `/chat/?c=${made.id}` });
    // A taken name is refused and records nothing.
    const afterMake = await total();
    expect((await call("POST", "/api/v1/conversations", { as: TANVIR, body: { kind: "channel", name: "lab-watercooler", private: false, memberIds: [] } })).status).toBe(409);
    expect(await total()).toBe(afterMake);

    const secret = "zebra-quartz-confidential-text";
    await json("POST", `/api/v1/conversations/${made.id}/messages`, { as: TANVIR, body: { text: secret } });
    expect((await call("POST", `/api/v1/conversations/${made.id}/archive`, { as: FARHAN })).status).toBe(403);
    await json("POST", `/api/v1/conversations/${made.id}/archive`, { as: TANVIR });
    expect(await lastOf("chat.channel_archived")).toMatchObject({ actorId: TANVIR, text: "archived the channel #lab-watercooler" });
    const archived = (await rows("chat.channel_archived")).length;
    await json("POST", `/api/v1/conversations/${made.id}/restore`, { as: TANVIR });
    expect(await rows("chat.channel_archived")).toHaveLength(archived);

    const all = await db().select().from(schema.activityEvents).all();
    expect(all.some((r) => JSON.stringify(r).includes(secret))).toBe(false);
    expect(all.filter((r) => r.event.startsWith("chat.")).every((r) => r.event === "chat.channel_created" || r.event === "chat.channel_archived")).toBe(true);
  });
});
