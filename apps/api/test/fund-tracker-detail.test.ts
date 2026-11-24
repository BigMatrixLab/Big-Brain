import { env } from "cloudflare:test";
import { schema } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import type { FundOpportunity, FundOpportunityDetail } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as financeSeed } from "../src/modules/finance/seed";
import { reminderFor } from "../src/modules/fund-tracker/jobs";
import { seed as trackerSeed } from "../src/modules/fund-tracker/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// Fund tracker detail panel: files and history (Superadmin only), and the deadline reminder job.

const TANVIR = "usr_tanvir";
const FARHAN = "usr_farhan";
const MISBAH = "usr_misbah";
const SECRET = "test-cron-secret";
const DAY = 86_400_000;

const card = {
  title: "Climate data fellowship",
  funder: "Green futures fund",
  type: "fellowship",
  entityId: "lab",
  amountPoisha: 5_00_000_00,
  closesOn: "2027-02-10",
  link: "https://example.org/fellowship",
  ownerId: "usr_rafi",
};

const pdf = { name: "Call guidelines.pdf", sizeBytes: 120_000, contentType: "application/pdf" };

beforeAll(async () => {
  (env as { CRON_SECRET?: string }).CRON_SECRET = SECRET;
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(financeSeed);
  await seedModule(trackerSeed);
});

describe("fund tracker detail", () => {
  it("is for Superadmins only", async () => {
    for (const as of [MISBAH, FARHAN]) {
      expect((await call("GET", "/api/v1/fund-opportunities/opp_asr", { as })).status).toBe(403);
      expect((await call("POST", "/api/v1/fund-opportunities/opp_asr/files", { as, body: { kind: "call", file: pdf } })).status).toBe(403);
      expect((await call("DELETE", "/api/v1/fund-opportunities/opp_asr/files/fof_x", { as })).status).toBe(403);
    }
    expect((await call("GET", "/api/v1/fund-opportunities/opp_asr")).status).toBe(401);
    expect((await call("GET", "/api/v1/fund-opportunities/opp_missing", { as: TANVIR })).status).toBe(404);
  });

  it("shows the card with its history in words, newest first", async () => {
    const created = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: card });
    await json("PATCH", `/api/v1/fund-opportunities/${created.id}`, { as: TANVIR, body: { ...card, amountPoisha: 6_00_000_00, closesOn: "2027-02-20" } });
    await json("POST", `/api/v1/fund-opportunities/${created.id}/move`, { as: TANVIR, body: { stage: "applying", index: 0 } });
    const detail = await json<FundOpportunityDetail>("GET", `/api/v1/fund-opportunities/${created.id}`, { as: TANVIR });
    expect(detail).toMatchObject({ id: created.id, title: card.title, stage: "applying", files: [] });
    expect(detail.history.map((h) => h.summary)).toEqual(["Moved from Found to Applying", "Changed the amount, deadline", "Added to Found"]);
    expect(detail.history[0]?.actor.id).toBe(TANVIR);
  });

  it("attaches, removes and restores a file, never deleting it", async () => {
    const id = "opp_asr";
    const added = await json<FundOpportunityDetail>("POST", `/api/v1/fund-opportunities/${id}/files`, { as: TANVIR, body: { kind: "call", file: pdf } });
    expect(added.files).toHaveLength(1);
    const file = added.files[0];
    expect(file).toMatchObject({ kind: "call", name: pdf.name, sizeBytes: pdf.sizeBytes, contentType: "application/pdf", addedBy: { id: TANVIR } });
    expect(added.history[0]?.summary).toBe("Added call document: Call guidelines.pdf");

    const removed = await json<FundOpportunityDetail>("DELETE", `/api/v1/fund-opportunities/${id}/files/${file?.id}`, { as: TANVIR });
    expect(removed.files).toHaveLength(0);
    expect(removed.history[0]?.summary).toBe("Removed call document: Call guidelines.pdf");
    const row = await db().select().from(schema.fundOpportunityFiles).where(eq(schema.fundOpportunityFiles.id, file?.id ?? "")).get();
    expect(row?.removedBy).toBe(TANVIR);

    const back = await json<FundOpportunityDetail>("POST", `/api/v1/fund-opportunities/${id}/files/${file?.id}/restore`, { as: TANVIR });
    expect(back.files.map((f) => f.id)).toEqual([file?.id]);
    expect((await call("DELETE", `/api/v1/fund-opportunities/${id}/files/fof_missing`, { as: TANVIR })).status).toBe(404);
  });

  it("refuses an upload that is not the viewer's own Fund tracker upload", async () => {
    const now = Date.now();
    await db().insert(schema.files).values({ id: "fil_other_module", r2Key: "finance/x", filename: "x.pdf", contentType: "application/pdf", sizeBytes: 1, ownerModule: "finance", uploadedBy: TANVIR, createdAt: now });
    const res = await call("POST", "/api/v1/fund-opportunities/opp_asr/files", { as: TANVIR, body: { kind: "draft", file: { ...pdf, fileId: "fil_other_module" } } });
    expect(res.status).toBe(400);
    expect((await call("POST", "/api/v1/fund-opportunities/opp_asr/files", { as: TANVIR, body: { kind: "nope", file: pdf } })).status).toBe(400);
  });
});

describe("fund deadline reminders", () => {
  it("picks the 1 day and 7 day reminders", () => {
    expect([-1, 0, 1, 2, 7, 8].map(reminderFor)).toEqual([null, 1, 1, 7, 7, null]);
  });

  it("reminds the owner and team once, or every Superadmin when nobody owns the call", async () => {
    const day = (n: number) => dhakaDayKey(Date.now() + n * DAY);
    const owned = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: { ...card, title: "Closing tomorrow", closesOn: day(1), assigneeIds: ["usr_nadia"] } });
    const orphan = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: { ...card, title: "Closing in five days", closesOn: day(5), ownerId: null } });
    const later = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: { ...card, title: "Closing next month", closesOn: day(20) } });

    const run = () => call("POST", "/api/internal/jobs/fund-deadlines?force=1", { headers: { "x-cron-secret": SECRET } });
    expect((await run()).status).toBe(200);

    const sent = async (id: string) => (await db().select().from(schema.fundOpportunityReminders).where(eq(schema.fundOpportunityReminders.opportunityId, id)).all()).map((r) => r.daysBefore);
    expect(await sent(owned.id)).toEqual([1]);
    expect(await sent(orphan.id)).toEqual([7]);
    expect(await sent(later.id)).toEqual([]);

    const inbox = async (userId: string, title: string) =>
      (await db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.kind, "fund_deadline"))).all()).filter((n) => n.payload.title.startsWith(title));
    const rafi = await inbox("usr_rafi", "Closing tomorrow");
    expect(rafi).toHaveLength(1);
    // Rafi is an Admin and Nadia a Member: the Fund tracker is Superadmin only, so neither gets its link.
    expect(rafi[0]?.payload).toMatchObject({ title: "Closing tomorrow closes tomorrow", link: null });
    expect(await inbox("usr_nadia", "Closing tomorrow")).toHaveLength(1);
    expect((await inbox(TANVIR, "Closing in five days"))[0]?.payload.link).toBe(`/fund-tracker/?card=${orphan.id}`);
    expect(await inbox("usr_rafi", "Closing next month")).toHaveLength(0);

    // A second run sends nothing new.
    expect((await run()).status).toBe(200);
    expect(await inbox("usr_rafi", "Closing tomorrow")).toHaveLength(1);
    expect(await sent(owned.id)).toEqual([1]);
  });
});
