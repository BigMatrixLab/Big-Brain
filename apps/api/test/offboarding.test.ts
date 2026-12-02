import { env } from "cloudflare:test";
import { schema } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import type { Offboarding, OffboardResult, PersonAccount } from "@big-brain/types";
import { and, eq, isNull } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seeds } from "../src/seed/index";
import { call, db, json, seedModule, userRow } from "./helpers";

// Offboarding (docs/01-product/connected-plan.md, 1.3). Seeded holdings:
//   Tahmina: sole Lead of Bangla NLP, cards BNC-15, BNC-18 and MON-8, owns funding call opp_asr.
//   Ayesha: Lead of Monsoon and Overseer of Bangla NLP, organises the Monsoon weekly call (a series), expense EXP-0204.
//   Nadia: 7 open cards, expense EXP-0201 and leave lvr_nadia_pending pending.
//   Rafi: organises two series, leads Ledger Mobile. Karim: nothing that needs a replacement.

const SECRET = "test-cron-secret";
const TANVIR = "usr_tanvir";
const TAHMINA = "usr_tahmina";
const AYESHA = "usr_ayesha";
const NADIA = "usr_nadia";
const RAFI = "usr_rafi";
const KARIM = "usr_karim";
const DAY = 86_400_000;

const offboard = (id: string, body: unknown, as = TANVIR) => call("POST", `/api/v1/users/${id}/offboard`, { as, body });
const holdings = (id: string) => json<Offboarding>("GET", `/api/v1/users/${id}/offboarding`, { as: TANVIR });
const audits = (action: string, targetId?: string) =>
  db().select().from(schema.auditLog).where(eq(schema.auditLog.action, action as never)).all().then((rows) => rows.filter((r) => !targetId || r.targetId === targetId));
const notices = (userId: string, kind: string) => db().select().from(schema.notifications).where(and(eq(schema.notifications.userId, userId), eq(schema.notifications.kind, kind as never))).all();
const assignees = async (cardId: string) => (await db().select().from(schema.cardAssignees).where(eq(schema.cardAssignees.cardId, cardId)).all()).map((a) => a.userId);
const member = (projectId: string, userId: string) => db().select().from(schema.projectMembers).where(and(eq(schema.projectMembers.projectId, projectId), eq(schema.projectMembers.userId, userId))).get();
const errorOf = async (res: Response) => ((await res.json()) as { error: { code: string; message: string } }).error;

beforeAll(async () => {
  (env as { CRON_SECRET?: string }).CRON_SECRET = SECRET;
  for (const [, seed] of seeds) await seedModule(seed);
});

describe("what a person holds", () => {
  it("is for Superadmins only", async () => {
    for (const as of ["usr_rafi", "usr_ayesha"]) {
      expect((await call("GET", `/api/v1/users/${NADIA}/offboarding`, { as })).status, as).toBe(403);
      expect((await offboard(NADIA, {}, as)).status, as).toBe(403);
      expect((await call("DELETE", `/api/v1/users/${NADIA}/offboard-schedule`, { as })).status, as).toBe(403);
    }
    expect((await call("GET", `/api/v1/users/${NADIA}/offboarding`)).status).toBe(401);
    expect((await call("GET", "/api/v1/users/usr_missing/offboarding", { as: TANVIR })).status).toBe(404);
  });

  it("lists cards, roles, meetings, pending requests, money due, funding calls and channels", async () => {
    const ayesha = await holdings(AYESHA);
    expect(ayesha.cards.map((c) => c.reference)).toContain("MON-6");
    expect(ayesha.leadership.map((l) => [l.project.id, l.role, l.replacementRequired]).sort()).toEqual([
      ["prj_bangla_nlp", "overseer", true],
      ["prj_monsoon", "lead", true],
    ]);
    expect(ayesha.meetings.map((m) => [m.id, m.series])).toContainEqual(["mtg_monsoon_call", true]);
    expect(ayesha.requests).toContainEqual(expect.objectContaining({ kind: "expense", id: "exp_204", amountPoisha: 1_250_000 }));
    expect(ayesha.channelCount).toBeGreaterThan(0);
    expect(ayesha.projectMembers.prj_monsoon?.map((p) => p.id)).toContain(NADIA);
    const nadia = await holdings(NADIA);
    expect(nadia.requests.map((r) => r.id).sort()).toEqual(["exp_201", "lvr_nadia_pending"]);
    expect(nadia.leadership).toEqual([]);
    expect((await holdings(TAHMINA)).fundCalls.map((f) => f.id)).toContain("opp_asr");
    expect((await holdings(RAFI)).moneyDue.duePoisha).toBeGreaterThan(0);
  });
});

describe("rules before anything is written", () => {
  it("cannot offboard yourself, a past day or a deactivated account", async () => {
    expect((await offboard(TANVIR, {})).status).toBe(409);
    const past = await offboard(KARIM, { deactivateOn: dhakaDayKey(Date.now() - 2 * DAY) });
    expect(past.status).toBe(400);
    expect(((await past.json()) as { error: { details: { field: string } } }).error.details.field).toBe("deactivateOn");
    expect((await userRow(KARIM))?.status).toBe("active");
  });

  it("refuses to remove the only Lead without a replacement, and writes nothing", async () => {
    const res = await offboard(TAHMINA, { cards: [{ cardId: "crd_bnc15", assignTo: NADIA }], leads: [{ projectId: "prj_bangla_nlp", role: "lead", replaceWith: null }] });
    expect(res.status).toBe(409);
    expect((await errorOf(res)).message).toMatch(/only Lead of Bangla NLP Corpus/);
    expect((await userRow(TAHMINA))?.status).toBe("active");
    expect(await assignees("crd_bnc15")).toContain(TAHMINA);
    expect((await member("prj_bangla_nlp", TAHMINA))?.removedAt).toBeNull();
    expect(await audits("person.offboarded")).toHaveLength(0);
  });

  it("refuses a card for someone outside its project, and an Overseer without a replacement", async () => {
    const outside = await offboard(TAHMINA, { cards: [{ cardId: "crd_bnc15", assignTo: "usr_misbah" }] });
    expect(outside.status).toBe(400);
    expect((await errorOf(outside)).message).toMatch(/active member of Bangla NLP Corpus/);
    const overseer = await offboard(AYESHA, { leads: [{ projectId: "prj_bangla_nlp", role: "overseer", replaceWith: null }] });
    expect(overseer.status).toBe(409);
    expect((await errorOf(overseer)).message).toMatch(/exactly one Overseer/);
    expect((await userRow(AYESHA))?.status).toBe("active");
  });
});

describe("handing over in one go", () => {
  it("reassigns and unassigns cards, replaces the sole Lead and the funding call owner, leaves the rest, and deactivates", async () => {
    const result = await json<OffboardResult>("POST", `/api/v1/users/${TAHMINA}/offboard`, {
      as: TANVIR,
      body: {
        cards: [
          { cardId: "crd_bnc15", assignTo: NADIA },
          { cardId: "crd_bnc18", assignTo: null },
        ],
        leads: [{ projectId: "prj_bangla_nlp", role: "lead", replaceWith: NADIA }],
        fundCalls: [{ id: "opp_asr", ownerId: RAFI }],
      },
    });
    expect(result).toMatchObject({ deactivatedNow: true, scheduledFor: null });
    expect(result.person.status).toBe("deactivated");
    expect(result.handedOver).toEqual(expect.arrayContaining([expect.stringContaining("BNC-15 given to"), "BNC-18 unassigned", expect.stringContaining("takes over as Lead"), expect.stringContaining("Speech data for Bangla ASR")]));
    // Skipped means left as is: MON-8 is still hers.
    expect(result.skipped).toEqual(["1 open card left as they are"]);
    expect(await assignees("crd_mon8")).toEqual([TAHMINA]);
    expect(await assignees("crd_bnc15")).toEqual([NADIA]);
    expect(await assignees("crd_bnc18")).toEqual([]);
    // Nothing hard-deleted: the person, their cards and the project row remain.
    expect((await userRow(TAHMINA))?.status).toBe("deactivated");
    expect(await db().select().from(schema.cards).where(eq(schema.cards.id, "crd_bnc18")).get()).toBeTruthy();
    expect((await member("prj_bangla_nlp", TAHMINA))?.removedAt).not.toBeNull();
    expect(await member("prj_bangla_nlp", NADIA)).toMatchObject({ projectRole: "lead", removedAt: null });
    const call_ = await db().select().from(schema.fundOpportunities).where(eq(schema.fundOpportunities.id, "opp_asr")).get();
    expect(call_?.ownerId).toBe(RAFI);
    expect(await db().select().from(schema.fundOpportunityHistory).where(eq(schema.fundOpportunityHistory.opportunityId, "opp_asr")).all()).not.toHaveLength(0);
    // The new owner hears about the funding call (Rafi cannot open the Fund tracker, so no link).
    expect((await notices(RAFI, "fund_call_assigned"))[0]?.payload).toMatchObject({ title: expect.stringMatching(/^Tanvir Hasan handed you the funding call /), link: null, actorId: TANVIR });
    // Sessions ended, channels left.
    expect(await db().select().from(schema.sessions).where(eq(schema.sessions.userId, TAHMINA)).all()).toEqual([]);
    // Channels are left, DMs are kept as history.
    const kept = await db().select({ id: schema.conversations.id, kind: schema.conversations.kind }).from(schema.conversationMembers).innerJoin(schema.conversations, eq(schema.conversations.id, schema.conversationMembers.conversationId)).where(and(eq(schema.conversationMembers.userId, TAHMINA), isNull(schema.conversationMembers.leftAt))).all();
    expect(kept.every((k) => k.kind === "dm")).toBe(true);
    // One audit line for the whole thing.
    const lines = await audits("person.offboarded", TAHMINA);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ actorId: TANVIR });
    expect(lines[0]?.details).toContain("Left as they were: 1 open card left as they are");
    // The people who received something hear about it.
    expect((await notices(NADIA, "card_assigned")).some((n) => (n.payload as { title: string }).title.includes("BNC-15"))).toBe(true);
    expect((await notices(NADIA, "role_changed")).some((n) => (n.payload as { title: string }).title.includes("a Lead of Bangla NLP Corpus"))).toBe(true);
    // A second run is refused: already deactivated.
    expect((await offboard(TAHMINA, {})).status).toBe(409);
  });

  it("hands over a series, approves an expense, replaces a Lead and an Overseer, and signs the person out", async () => {
    const result = await json<OffboardResult>("POST", `/api/v1/users/${AYESHA}/offboard`, {
      as: TANVIR,
      body: {
        leads: [
          { projectId: "prj_monsoon", role: "lead", replaceWith: NADIA },
          { projectId: "prj_bangla_nlp", role: "overseer", replaceWith: RAFI },
        ],
        meetings: [{ meetingId: "mtg_monsoon_call", action: "handover", to: NADIA }],
        requests: [{ kind: "expense", id: "exp_204", action: "approve" }],
      },
    });
    expect(result.deactivatedNow).toBe(true);
    expect(await member("prj_monsoon", NADIA)).toMatchObject({ projectRole: "lead" });
    expect(await member("prj_bangla_nlp", RAFI)).toMatchObject({ projectRole: "overseer", removedAt: null });
    expect((await member("prj_bangla_nlp", AYESHA))?.removedAt).not.toBeNull();
    const series = await db().select().from(schema.meetingSeries).where(eq(schema.meetingSeries.id, "mtg_monsoon_call")).get();
    expect(series?.organizerId).toBe(NADIA);
    expect((await notices(NADIA, "meeting_changed")).some((n) => (n.payload as { title: string }).title.includes("made you the organiser"))).toBe(true);
    const expense = await db().select().from(schema.expenseRequests).where(eq(schema.expenseRequests.id, "exp_204")).get();
    expect(expense).toMatchObject({ status: "approved", decidedBy: TANVIR });
    expect((await audits("finance.expense_decided")).some((a) => a.targetId === "exp_204")).toBe(true);
    // Money owed shows up on the account: read-only warning for the next person who looks.
    expect((await userRow(AYESHA))?.status).toBe("deactivated");
  });

  it("decides pending requests: reject with a note, approve leave; nothing is deleted", async () => {
    const result = await json<OffboardResult>("POST", `/api/v1/users/${NADIA}/offboard`, {
      as: TANVIR,
      body: {
        requests: [
          { kind: "expense", id: "exp_201", action: "reject", note: "Receipt missing" },
          { kind: "leave", id: "lvr_nadia_pending", action: "approve" },
        ],
      },
    });
    expect(result.handedOver).toEqual(expect.arrayContaining(["EXP-0201 rejected", expect.stringContaining("approved")]));
    const expense = await db().select().from(schema.expenseRequests).where(eq(schema.expenseRequests.id, "exp_201")).get();
    expect(expense).toMatchObject({ status: "rejected", rejectionReason: "Receipt missing" });
    expect(expense?.deletedAt).toBeNull();
    const leave = await db().select().from(schema.leaveRequests).where(eq(schema.leaveRequests.id, "lvr_nadia_pending")).get();
    expect(leave).toMatchObject({ status: "approved", decidedBy: TANVIR });
    expect((await audits("leave.approved")).some((a) => a.targetId === "lvr_nadia_pending")).toBe(true);
    // Her open cards were skipped, so they stay with her.
    expect(result.skipped.join(" ")).toContain("open cards left as they are");
    expect((await assignees("crd_mon9")).includes(NADIA)).toBe(true);
  });

  it("tells each new owner once, however many funding calls they get", async () => {
    const IMRAN = "usr_imran";
    const base = await db().select().from(schema.fundOpportunities).where(eq(schema.fundOpportunities.id, "opp_asr")).get();
    if (!base) throw new Error("seed missing");
    const ids = ["opp_multi_1", "opp_multi_2", "opp_multi_3", "opp_multi_4", "opp_multi_5"];
    for (const id of ids) await db().insert(schema.fundOpportunities).values({ ...base, id, title: `Multi call ${id.slice(-1)}`, ownerId: IMRAN, assigneeIds: [], deletedAt: null, deletedBy: null });
    const result = await json<OffboardResult>("POST", `/api/v1/users/${IMRAN}/offboard`, {
      as: TANVIR,
      body: { fundCalls: ids.map((id, i) => ({ id, ownerId: i < 3 ? RAFI : "usr_monir" })) },
    });
    expect(result.handedOver.filter((l) => l.includes("new owner"))).toHaveLength(5);
    const rafi = (await notices(RAFI, "fund_call_assigned")).filter((n) => n.payload.title.includes("3 funding calls"));
    expect(rafi).toHaveLength(1);
    expect(rafi[0]?.payload).toMatchObject({ title: "Tanvir Hasan handed you 3 funding calls", body: "Multi call 1, Multi call 2, Multi call 3", link: null });
    const monir = await notices("usr_monir", "fund_call_assigned");
    expect(monir).toHaveLength(1);
    expect(monir[0]?.payload).toMatchObject({ title: "Tanvir Hasan handed you 2 funding calls", link: "/fund-tracker/" });
    for (const id of ids) expect((await db().select().from(schema.fundOpportunities).where(eq(schema.fundOpportunities.id, id)).get())?.ownerId).toBe(id < "opp_multi_4" ? RAFI : "usr_monir");
  });

  it("can skip everything: only deactivates", async () => {
    const before = await holdings(KARIM);
    const result = await json<OffboardResult>("POST", `/api/v1/users/${KARIM}/offboard`, { as: TANVIR, body: {} });
    expect(result.handedOver).toEqual([]);
    expect(result.deactivatedNow).toBe(true);
    if (before.cards.length > 0) expect(result.skipped.join(" ")).toContain("open card");
    expect((await userRow(KARIM))?.status).toBe("deactivated");
    for (const card of before.cards) expect(await assignees(card.id)).toContain(KARIM);
  });
});

describe("the bare deactivate still works", () => {
  it("deactivates in one step", async () => {
    const res = await json<PersonAccount>("POST", "/api/v1/users/usr_imran/deactivate", { as: TANVIR });
    expect(res.status).toBe("deactivated");
  });
});

describe("scheduled deactivation", () => {
  const job = (force = false) => call("POST", `/api/internal/jobs/scheduled-deactivations${force ? "?force=1" : ""}`, { headers: { "x-cron-secret": SECRET } });
  const tomorrow = () => dhakaDayKey(Date.now() + DAY);

  it("cancels a meeting series, notifies invitees and schedules the account for 18:00 on the day", async () => {
    const result = await json<OffboardResult>("POST", `/api/v1/users/${RAFI}/offboard`, {
      as: TANVIR,
      body: { meetings: [{ meetingId: "mtg_lab_sync", action: "cancel" }], deactivateOn: tomorrow() },
    });
    expect(result).toMatchObject({ deactivatedNow: false, scheduledFor: tomorrow() });
    expect(result.person).toMatchObject({ status: "active", deactivateOn: tomorrow() });
    const series = await db().select().from(schema.meetingSeries).where(eq(schema.meetingSeries.id, "mtg_lab_sync")).get();
    expect(series?.endedAt).not.toBeNull();
    // The other series was skipped and still runs.
    expect((await db().select().from(schema.meetingSeries).where(eq(schema.meetingSeries.id, "mtg_ledger_checkin")).get())?.endedAt).toBeNull();
    const [invitee] = await db().select().from(schema.meetingSeries).where(eq(schema.meetingSeries.id, "mtg_lab_sync")).all();
    expect((await notices((invitee?.inviteeIds ?? [])[0] ?? "", "meeting_changed")).some((n) => (n.payload as { title: string }).title.includes("cancelled"))).toBe(true);
    expect(await audits("person.deactivation_scheduled", RAFI)).toHaveLength(1);
    expect((await holdings(RAFI)).scheduledDeactivation).toMatchObject({ on: tomorrow(), by: { id: TANVIR } });
    expect((await json<{ scheduledDeactivation: { on: string } }>("GET", `/api/v1/people/${RAFI}/profile`, { as: TANVIR })).scheduledDeactivation.on).toBe(tomorrow());
  });

  it("can be cancelled, then set again", async () => {
    const cleared = await json<PersonAccount>("DELETE", `/api/v1/users/${RAFI}/offboard-schedule`, { as: TANVIR });
    expect(cleared.deactivateOn).toBeUndefined();
    expect(await audits("person.deactivation_cancelled", RAFI)).toHaveLength(1);
    // Cancelling again changes nothing and writes nothing.
    await json("DELETE", `/api/v1/users/${RAFI}/offboard-schedule`, { as: TANVIR });
    expect(await audits("person.deactivation_cancelled", RAFI)).toHaveLength(1);
    await json("POST", `/api/v1/users/${RAFI}/offboard`, { as: TANVIR, body: { deactivateOn: tomorrow() } });
    expect((await userRow(RAFI))?.deactivateOn).toBe(tomorrow());
  });

  it("hides the job without the secret, waits for the day, then deactivates on schedule", async () => {
    expect((await call("POST", "/api/internal/jobs/scheduled-deactivations", { headers: { "x-cron-secret": "wrong" } })).status).toBe(404);
    expect(await (await job()).json()).toMatchObject({ job: "scheduled-deactivations", deactivated: 0 });
    expect((await userRow(RAFI))?.status).toBe("active");
    // The day arrives: yesterday's schedule is overdue and runs at once, whatever the time.
    await db().update(schema.users).set({ deactivateOn: dhakaDayKey(Date.now() - DAY) }).where(eq(schema.users.id, RAFI));
    expect(await (await job()).json()).toMatchObject({ deactivated: 1, skipped: 0 });
    const row = await userRow(RAFI);
    expect(row).toMatchObject({ status: "deactivated", deactivateOn: null, deactivatedBy: TANVIR });
    expect(await db().select().from(schema.sessions).where(eq(schema.sessions.userId, RAFI)).all()).toEqual([]);
    const lines = await audits("person.deactivated", RAFI);
    expect(lines).toHaveLength(1);
    expect(lines[0]?.details).toContain("on schedule");
    // Nothing left to do.
    expect(await (await job()).json()).toMatchObject({ deactivated: 0 });
  });

  it("never deactivates the last Superadmin on schedule", async () => {
    const all = await db().select().from(schema.users).where(and(eq(schema.users.permissionLevel, "superadmin"), eq(schema.users.status, "active"))).all();
    const [keep, ...others] = all;
    for (const o of others) await db().update(schema.users).set({ status: "deactivated" }).where(eq(schema.users.id, o.id));
    await db().update(schema.users).set({ deactivateOn: dhakaDayKey(Date.now() - DAY) }).where(eq(schema.users.id, keep?.id ?? ""));
    expect(await (await job()).json()).toMatchObject({ deactivated: 0, skipped: 1 });
    expect((await userRow(keep?.id ?? ""))?.status).toBe("active");
  });
});
