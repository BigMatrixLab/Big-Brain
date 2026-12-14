import { schema } from "@big-brain/db";
import type { Fund, FundOpportunity } from "@big-brain/types";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as financeSeed } from "../src/modules/finance/seed";
import { seed as trackerSeed } from "../src/modules/fund-tracker/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { clock } from "../src/modules/finance/rules";
import { call, db, json, seedModule, seedPeople } from "./helpers";

const MONIR = "usr_monir";
const notices = (userId: string) => db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.kind, "fund_call_assigned"))).all();

// Fund tracker (testing.md): permissions per level, moves, approving opens exactly one fund, archive and restore.

const TANVIR = "usr_tanvir";
const FARHAN = "usr_farhan";
const MISBAH = "usr_misbah";

const card = {
  title: "Open data challenge",
  funder: "Open data trust",
  type: "award",
  entityId: "solutions",
  amountPoisha: 3_00_000_00,
  closesOn: "2026-12-20",
  link: "https://example.org/call",
  ownerId: "usr_rafi",
};

beforeAll(async () => {
  clock.now = () => Date.parse("2026-11-18T04:30:00Z");
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(financeSeed);
  await seedModule(trackerSeed);
});

describe("fund tracker", () => {
  // Members and Admins a Superadmin gave it to are covered in fund-tracker-access.test.ts.
  it("is closed to Members and Admins without access", async () => {
    for (const as of [MISBAH, FARHAN]) {
      expect((await call("GET", "/api/v1/fund-opportunities", { as })).status).toBe(403);
      expect((await call("POST", "/api/v1/fund-opportunities", { as, body: card })).status).toBe(403);
      expect((await call("POST", "/api/v1/fund-opportunities/opp_asr/approve", { as, body: { totalPoisha: 1, startsOn: "2026-12-01", endsOn: "2027-11-30" } })).status).toBe(403);
    }
    expect((await call("GET", "/api/v1/fund-opportunities")).status).toBe(401);
  });

  it("lists the seeded board by stage and filters by entity", async () => {
    const all = await json<FundOpportunity[]>("GET", "/api/v1/fund-opportunities", { as: TANVIR });
    expect(all.map((o) => o.stage)).toEqual(["found", "found", "found", "applying", "applying", "applied", "applied", "approved", "rejected"]);
    expect(all.find((o) => o.stage === "approved")?.fund).toMatchObject({ id: "fund_lab_grant", code: "LAB" });
    const company = await json<FundOpportunity[]>("GET", "/api/v1/fund-opportunities?entity=solutions", { as: TANVIR });
    expect(company.every((o) => o.entityId === "solutions")).toBe(true);
  });

  it("adds, edits and moves a card, stamping the applied day and a rejection reason", async () => {
    const created = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: card });
    expect(created).toMatchObject({ stage: "found", owner: { id: "usr_rafi" }, appliedOn: null });
    expect((await call("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: { ...card, link: "not a link" } })).status).toBe(400);
    const edited = await json<FundOpportunity>("PATCH", `/api/v1/fund-opportunities/${created.id}`, { as: TANVIR, body: { ...card, amountPoisha: 3_50_000_00 } });
    expect(edited.amountPoisha).toBe(3_50_000_00);
    const applied = await json<FundOpportunity>("POST", `/api/v1/fund-opportunities/${created.id}/move`, { as: TANVIR, body: { stage: "applied", index: 0 } });
    expect(applied).toMatchObject({ stage: "applied", appliedOn: "2026-11-18" });
    const board = await json<FundOpportunity[]>("GET", "/api/v1/fund-opportunities", { as: TANVIR });
    expect(board.filter((o) => o.stage === "applied")[0]?.id).toBe(created.id);
    const rejected = await json<FundOpportunity>("POST", `/api/v1/fund-opportunities/${created.id}/move`, { as: TANVIR, body: { stage: "rejected", reason: "Too small" } });
    expect(rejected).toMatchObject({ stage: "rejected", rejectionReason: "Too small" });
    expect(rejected.decidedAt).not.toBeNull();
    const back = await json<FundOpportunity>("POST", `/api/v1/fund-opportunities/${created.id}/move`, { as: TANVIR, body: { stage: "found" } });
    expect(back).toMatchObject({ stage: "found", rejectionReason: null, decidedAt: null });
    expect((await call("POST", `/api/v1/fund-opportunities/${created.id}/move`, { as: TANVIR, body: { stage: "approved" } })).status).toBe(400);
    const history = await db().select().from(schema.fundOpportunityHistory).where(eq(schema.fundOpportunityHistory.opportunityId, created.id)).all();
    expect(history.map((h) => h.action)).toEqual(["created", "edited", "moved", "moved", "moved"]);
  });

  it("tells the new owner when a call is handed over, but not when it changes nothing or goes to the person themselves", async () => {
    const made = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities", { as: TANVIR, body: card });
    const edit = (as: string, ownerId: string | undefined) => json<FundOpportunity>("PATCH", `/api/v1/fund-opportunities/${made.id}`, { as, body: { ...card, ownerId } });
    // Creating with an owner is not a handover.
    expect(await notices("usr_rafi")).toHaveLength(0);
    await edit(TANVIR, MONIR);
    const [got] = await notices(MONIR);
    expect(got?.payload).toMatchObject({ title: "Tanvir Hasan handed you the funding call Open data challenge", link: `/fund-tracker/?card=${made.id}`, actorId: TANVIR });
    // Same owner again: nothing new. Someone who cannot open the tracker hears it without a link.
    await edit(TANVIR, MONIR);
    expect(await notices(MONIR)).toHaveLength(1);
    await edit(TANVIR, MISBAH);
    expect((await notices(MISBAH))[0]?.payload).toMatchObject({ link: null });
    // Assigning it to yourself, or to nobody, tells no one.
    await edit(MONIR, MONIR);
    expect(await notices(MONIR)).toHaveLength(1);
    await edit(TANVIR, undefined);
    expect(await notices(TANVIR)).toHaveLength(0);
    const pushes = await db().select().from(schema.outbox).where(and(eq(schema.outbox.channel, "push"), eq(schema.outbox.recipient, MONIR))).all();
    expect(pushes.some((p) => (p.payload as { url?: string }).url === `/fund-tracker/?card=${made.id}`)).toBe(true);
  });

  it("approves a card by opening exactly one fund in Finance, in one step, and audits it", async () => {
    const before = (await db().select().from(schema.funds).all()).length;
    const approved = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities/opp_asr/approve", {
      as: TANVIR,
      body: { totalPoisha: 18_00_000_00, startsOn: "2026-12-01", endsOn: "2027-11-30", code: "asr" },
    });
    expect(approved).toMatchObject({ stage: "approved", fund: { code: "ASR", name: "Speech data for Bangla ASR" } });
    expect((await db().select().from(schema.funds).all()).length).toBe(before + 1);
    const fund = await json<Fund>("GET", `/api/v1/funds/${approved.fund?.id}`, { as: TANVIR }).then((s) => (s as unknown as { fund: Fund }).fund);
    expect(fund).toMatchObject({ totalPoisha: 18_00_000_00, source: "EdTech innovation fund", entityId: "lab", type: "grant", project: { id: "prj_bangla_nlp" } });
    expect(fund.heads.map((h) => h.name)).toEqual(expect.arrayContaining(["RA salary", "Equipment", "Data collection", "Transportation", "Others"]));
    // Once approved, it cannot be approved again or moved.
    expect((await call("POST", "/api/v1/fund-opportunities/opp_asr/approve", { as: TANVIR, body: { totalPoisha: 1, startsOn: "2026-12-01", endsOn: "2027-11-30" } })).status).toBe(409);
    expect((await call("POST", "/api/v1/fund-opportunities/opp_asr/move", { as: TANVIR, body: { stage: "found" } })).status).toBe(409);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "finance.opportunity_approved")).all();
    expect(audit).toHaveLength(1);
  });

  it("opens no fund when approval fails, and a taken code is refused", async () => {
    const before = (await db().select().from(schema.funds).all()).length;
    const res = await call("POST", "/api/v1/fund-opportunities/opp_air/approve", { as: TANVIR, body: { totalPoisha: 1, startsOn: "2026-12-01", endsOn: "2027-11-30", code: "LAB" } });
    expect(res.status).toBe(409);
    expect((await db().select().from(schema.funds).all()).length).toBe(before);
    const still = await db().select().from(schema.fundOpportunities).where(and(eq(schema.fundOpportunities.id, "opp_air"))).get();
    expect(still?.stage).toBe("applying");
  });

  it("archives with undo, never deleting", async () => {
    expect((await call("DELETE", "/api/v1/fund-opportunities/opp_fellowship", { as: TANVIR })).status).toBe(204);
    expect((await json<FundOpportunity[]>("GET", "/api/v1/fund-opportunities", { as: TANVIR })).some((o) => o.id === "opp_fellowship")).toBe(false);
    expect(await db().select().from(schema.fundOpportunities).where(eq(schema.fundOpportunities.id, "opp_fellowship")).get()).toBeTruthy();
    const restored = await json<FundOpportunity>("POST", "/api/v1/fund-opportunities/opp_fellowship/restore", { as: TANVIR });
    expect(restored.stage).toBe("found");
  });
});
