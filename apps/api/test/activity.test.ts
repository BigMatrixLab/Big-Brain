import { env } from "cloudflare:test";
import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { activityItems, type ActivityInput } from "../src/common/activity";
import { registerJob } from "../src/modules/jobs/routes";
import { runActivityDigest } from "../src/modules/activity/jobs";
import { call, db, json, seedPeople } from "./helpers";

// Superadmin activity email (feature-plan.md, Notifications). Superadmins: usr_tanvir, usr_monir.

const TANVIR = "usr_tanvir";
const MONIR = "usr_monir";
const FARHAN = "usr_farhan";
const SECRET = "test-cron-secret";
const E = env as { CRON_SECRET?: string; APP_URL: string };

const cardCreated = (over: Partial<ActivityInput> = {}): ActivityInput => ({
  event: "projects.card_created",
  actorId: FARHAN,
  text: "created the card Login page",
  place: "Scriptor",
  link: "/projects/board/?id=prj_scriptor&card=SCR-1",
  ...over,
});

async function record(input: ActivityInput) {
  const items = await activityItems(db(), env as never, input);
  await db().batch(items as [(typeof items)[number], ...typeof items]);
}

const mail = async () => db().select().from(schema.outbox).where(eq(schema.outbox.channel, "email")).all();
const to = async (address: string) => (await mail()).filter((m) => m.recipient === address);
const setMode = (userId: string, event: string, mode: "instant" | "hourly" | "daily" | "off") =>
  db().insert(schema.activityEmailPrefs).values({ userId, event, mode, updatedAt: 1 }).onConflictDoUpdate({ target: [schema.activityEmailPrefs.userId, schema.activityEmailPrefs.event], set: { mode } });

// 2026-11-18: 09:00 UTC is 15:00 in Dhaka; 12:00 UTC is 18:00.
const AFTERNOON = Date.parse("2026-11-18T09:00:00Z");
const SIX_PM = Date.parse("2026-11-18T12:00:00Z");

describe("activity email", () => {
  beforeAll(async () => {
    E.CRON_SECRET = SECRET;
    await seedPeople();
  });
  beforeEach(async () => {
    await db().delete(schema.activityEvents);
    await db().delete(schema.activityEmailPrefs);
    await db().delete(schema.activityDigestState);
    await db().delete(schema.outbox);
    await db().delete(schema.libraryDocuments);
    await db().delete(schema.files);
  });

  describe("instant email", () => {
    it("emails every Instant Superadmin except the actor", async () => {
      await record(cardCreated({ at: AFTERNOON }));
      const messages = await mail();
      expect(messages.map((m) => m.recipient).sort()).toEqual(["monir@big-matrix.com", "tanvir@big-matrix.com"]);
      const payload = messages[0]!.payload as { subject: string; text: string };
      expect(payload.subject).toBe("Farhan Mahmud created the card Login page");
      expect(payload.text).toContain("Farhan Mahmud created the card Login page in Scriptor.");
      expect(payload.text).toContain("Wed 18 Nov 2026, 3:00 pm Dhaka time");
      expect(payload.text).toContain(`${E.APP_URL}/projects/board/?id=prj_scriptor&card=SCR-1`);
      expect(payload.text).toContain("Change these emails in Settings > Notifications.");
      expect(await db().select().from(schema.activityEvents).all()).toHaveLength(1);
    });

    it("never emails the actor about their own action", async () => {
      await record(cardCreated({ actorId: TANVIR }));
      expect((await mail()).map((m) => m.recipient)).toEqual(["monir@big-matrix.com"]);
    });

    it("uses a Big Brain subject for system events and caps it at 120 characters", async () => {
      await record({ event: "system.job_failed", actorId: null, text: "The scheduled job card-due failed" });
      expect(((await mail())[0]!.payload as { subject: string }).subject).toBe("Big Brain: The scheduled job card-due failed");
      await db().delete(schema.outbox);
      await record(cardCreated({ text: `created the card ${"x".repeat(300)}` }));
      expect(((await mail())[0]!.payload as { subject: string }).subject.length).toBe(120);
    });

    it("sends nothing for Hourly, Daily and Off, but still records the event", async () => {
      await setMode(TANVIR, "projects.card_created", "hourly");
      await setMode(MONIR, "projects.card_created", "off");
      await record(cardCreated());
      expect(await mail()).toHaveLength(0);
      await db().delete(schema.activityEvents);
      await setMode(TANVIR, "projects.card_created", "daily");
      await setMode(MONIR, "projects.card_created", "daily");
      await record(cardCreated());
      expect(await mail()).toHaveLength(0);
      expect(await db().select().from(schema.activityEvents).all()).toHaveLength(1);
    });

    it("only follows the mode of the event it is about", async () => {
      await setMode(MONIR, "projects.card_done", "off");
      await record(cardCreated());
      expect(await to("monir@big-matrix.com")).toHaveLength(1);
    });
  });

  describe("daily budget", () => {
    it("defers Instant email from the cutoff and puts it in the next hourly digest", async () => {
      const now = Date.now();
      for (let i = 0; i < 248; i += 10) {
        const rows = Array.from({ length: Math.min(10, 248 - i) }, (_, k) => ({
          id: `out_fill${i + k}`,
          channel: "email" as const,
          recipient: "x@example.com",
          payload: { subject: "s", text: "t" },
          status: "sent" as const,
          nextAttemptAt: now,
          createdAt: now,
        }));
        await db().insert(schema.outbox).values(rows);
      }
      await record(cardCreated({ at: now }));
      expect(await mail()).toHaveLength(248);
      const event = (await db().select().from(schema.activityEvents).all())[0]!;
      expect(event.budgetDeferred).toBe(true);

      const settings = await json<{ budget: { sentToday: number; instantPaused: boolean; limit: number; cutoff: number } }>("GET", "/api/v1/me/activity-email", { as: TANVIR });
      expect(settings.budget).toMatchObject({ sentToday: 248, limit: 300, cutoff: 250, instantPaused: false });

      const run = await runActivityDigest(db(), env as never, now + 1000);
      expect(run.result.hourly).toBe(2);
      const digest = (await to("monir@big-matrix.com"))[0]!.payload as { text: string };
      expect(digest.text).toContain("Farhan Mahmud created the card Login page in Scriptor");
    });
  });

  describe("digests", () => {
    it("groups events as in the catalog, skips when empty and advances covered_until", async () => {
      await setMode(TANVIR, "projects.card_created", "hourly");
      await setMode(TANVIR, "finance.expense_paid", "hourly");
      await setMode(TANVIR, "meetings.scheduled", "hourly");
      await record({ ...cardCreated(), at: AFTERNOON - 30 * 60_000 });
      await record({ event: "finance.expense_paid", actorId: MONIR, text: "paid an expense", place: "Finance", link: "/finance/", at: AFTERNOON - 20 * 60_000 });
      await record({ event: "meetings.scheduled", actorId: FARHAN, text: "scheduled Sprint review", place: null, link: null, at: AFTERNOON - 10 * 60_000 });
      await db().delete(schema.outbox);

      const first = await runActivityDigest(db(), env as never, AFTERNOON);
      expect(first.result).toMatchObject({ hourly: 1, daily: 0 });
      const messages = await to("tanvir@big-matrix.com");
      expect(messages).toHaveLength(1);
      const text = (messages[0]!.payload as { text: string }).text;
      const order = ["Projects", "Meetings", "Finance"].map((g) => text.indexOf(`\n${g}\n`));
      expect(order.every((i) => i > 0)).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      expect(text).toContain("2:30 pm  Farhan Mahmud created the card Login page in Scriptor  ");
      expect(text).toContain("/projects/board/?id=prj_scriptor&card=SCR-1");
      expect(text).toContain("2:40 pm  Dr Monir Uddin paid an expense in Finance");
      const state = await db().select().from(schema.activityDigestState).where(eq(schema.activityDigestState.userId, TANVIR)).all();
      expect(state).toEqual([{ userId: TANVIR, kind: "hourly", coveredUntil: AFTERNOON }]);

      const again = await runActivityDigest(db(), env as never, AFTERNOON + 3_600_000);
      expect(again.result.emails).toBe(0);
      expect(await to("tanvir@big-matrix.com")).toHaveLength(1);
      const moved = await db().select().from(schema.activityDigestState).where(eq(schema.activityDigestState.userId, TANVIR)).all();
      expect(moved[0]!.coveredUntil).toBe(AFTERNOON + 3_600_000);
    });

    it("leaves out the recipient's own actions and Instant events that were already emailed", async () => {
      await setMode(TANVIR, "projects.card_created", "hourly");
      await record(cardCreated({ actorId: TANVIR, at: AFTERNOON - 60_000 }));
      await record(cardCreated({ at: AFTERNOON - 60_000 }));
      await db().delete(schema.outbox);
      const run = await runActivityDigest(db(), env as never, AFTERNOON);
      const text = ((await to("tanvir@big-matrix.com"))[0]!.payload as { text: string }).text;
      expect(run.result.hourly).toBe(1);
      expect(text.match(/created the card/g)).toHaveLength(1);
      expect(text).toContain("Farhan Mahmud created");
      expect(await to("monir@big-matrix.com")).toHaveLength(0);
    });

    it("sends the daily digest only at 18:00 Dhaka, and then also for Daily events", async () => {
      await setMode(TANVIR, "projects.card_created", "daily");
      await record(cardCreated({ at: SIX_PM - 5 * 3_600_000 }));
      await db().delete(schema.outbox);
      const early = await runActivityDigest(db(), env as never, AFTERNOON);
      expect(early.result).toMatchObject({ daily: 0, emails: 0 });
      expect(await mail()).toHaveLength(0);
      const evening = await runActivityDigest(db(), env as never, SIX_PM);
      expect(evening.result.daily).toBe(1);
      const text = ((await to("tanvir@big-matrix.com"))[0]!.payload as { text: string }).text;
      expect(text).toContain("Farhan Mahmud created the card Login page in Scriptor");
      const daily = await db().select().from(schema.activityDigestState).where(eq(schema.activityDigestState.kind, "daily")).all();
      expect(daily.every((d) => d.coveredUntil === SIX_PM)).toBe(true);
    });
  });

  describe("scheduled checks at 18:00", () => {
    it("records a library document expiring in 30 days once a day", async () => {
      const doc = { categoryId: "lcat_mou", createdBy: MONIR, createdAt: 1, updatedBy: MONIR, updatedAt: 1 };
      await db().insert(schema.libraryDocuments).values([
        { id: "lib_soon", title: "Landlord agreement", expiresOn: "2026-12-18", ...doc },
        { id: "lib_later", title: "Other", expiresOn: "2026-12-19", ...doc },
        { id: "lib_archived", title: "Old", expiresOn: "2026-12-18", archivedAt: 5, ...doc },
      ]);
      await runActivityDigest(db(), env as never, AFTERNOON);
      expect(await db().select().from(schema.activityEvents).all()).toHaveLength(0);
      await runActivityDigest(db(), env as never, SIX_PM);
      await runActivityDigest(db(), env as never, SIX_PM + 60_000);
      const events = await db().select().from(schema.activityEvents).where(eq(schema.activityEvents.event, "documents.library_expiring")).all();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ actorId: null, link: "/documents/library/?doc=lib_soon" });
      expect(events[0]!.text).toContain("Landlord agreement");
      expect(await mail()).toHaveLength(2);
    });

    it("records a storage warning once a day past 8 GB", async () => {
      const file = { r2Key: "k1", filename: "big.bin", contentType: "application/octet-stream", ownerModule: "card", uploadedBy: MONIR, createdAt: 1 };
      await db().insert(schema.files).values({ id: "fil_big", sizeBytes: 9 * 1024 ** 3, confirmedAt: 2, ...file });
      await runActivityDigest(db(), env as never, SIX_PM);
      await runActivityDigest(db(), env as never, SIX_PM + 60_000);
      const events = await db().select().from(schema.activityEvents).where(eq(schema.activityEvents.event, "system.storage_warning")).all();
      expect(events).toHaveLength(1);
      expect(events[0]!.text).toContain("9.0 GB");
    });

    it("records nothing under 8 GB", async () => {
      await db().insert(schema.files).values({ id: "fil_small", r2Key: "k2", filename: "s", contentType: "text/plain", ownerModule: "card", uploadedBy: MONIR, createdAt: 1, sizeBytes: 1024, confirmedAt: 2 });
      await runActivityDigest(db(), env as never, SIX_PM);
      expect(await db().select().from(schema.activityEvents).all()).toHaveLength(0);
    });
  });

  describe("settings", () => {
    const path = "/api/v1/me/activity-email";

    it("is for Superadmins only", async () => {
      for (const as of ["usr_misbah", "usr_nadia", FARHAN]) {
        for (const method of ["GET", "PUT"]) {
          const res = await call(method, path, { as, body: method === "PUT" ? { changes: [{ event: "projects.card_created", mode: "off" }] } : undefined });
          expect(res.status, `${as} ${method}`).toBe(403);
          expect(((await res.json()) as { error: { code: string } }).error.code).toBe("forbidden");
        }
      }
      expect((await call("GET", path)).status).toBe(401);
      expect((await call("GET", path, { as: TANVIR })).status).toBe(200);
    });

    it("lists every catalog event in order, Instant by default", async () => {
      const { events } = await json<{ events: { event: string; mode: string }[] }>("GET", path, { as: TANVIR });
      expect(events.length).toBeGreaterThan(50);
      expect(events[0]).toEqual({ event: "people.invite_sent", mode: "instant" });
      expect(events.every((e) => e.mode === "instant")).toBe(true);
    });

    it("stores only modes that differ from Instant and deletes the row when set back", async () => {
      const set = await json<{ events: { event: string; mode: string }[] }>("PUT", path, {
        as: TANVIR,
        body: { changes: [{ event: "projects.card_created", mode: "hourly" }, { event: "leave.requested", mode: "instant" }] },
      });
      expect(set.events.find((e) => e.event === "projects.card_created")!.mode).toBe("hourly");
      expect(await db().select().from(schema.activityEmailPrefs).all()).toHaveLength(1);
      await json("PUT", path, { as: TANVIR, body: { changes: [{ event: "projects.card_created", mode: "daily" }] } });
      expect((await db().select().from(schema.activityEmailPrefs).all())[0]!.mode).toBe("daily");
      const back = await json<{ events: { event: string; mode: string }[] }>("PUT", path, { as: TANVIR, body: { changes: [{ event: "projects.card_created", mode: "instant" }] } });
      expect(await db().select().from(schema.activityEmailPrefs).all()).toHaveLength(0);
      expect(back.events.find((e) => e.event === "projects.card_created")!.mode).toBe("instant");
    });

    it("keeps each Superadmin's choices separate", async () => {
      await json("PUT", path, { as: TANVIR, body: { changes: [{ event: "projects.card_created", mode: "off" }] } });
      const { events } = await json<{ events: { event: string; mode: string }[] }>("GET", path, { as: MONIR });
      expect(events.find((e) => e.event === "projects.card_created")!.mode).toBe("instant");
    });

    it("rejects an unknown event key with a field message and changes nothing", async () => {
      const res = await call("PUT", path, { as: TANVIR, body: { changes: [{ event: "projects.card_created", mode: "off" }, { event: "nope.nothing", mode: "off" }] } });
      expect(res.status).toBe(400);
      const body = (await res.json()) as { error: { code: string; details: Record<string, string> } };
      expect(body.error.code).toBe("invalid_input");
      expect(body.error.details["changes.1.event"]).toBeTruthy();
      expect(await db().select().from(schema.activityEmailPrefs).all()).toHaveLength(0);
      expect((await call("PUT", path, { as: TANVIR, body: { changes: [{ event: "projects.card_created", mode: "weekly" }] } })).status).toBe(400);
    });
  });

  describe("system events", () => {
    it("records system.job_failed when a job throws, naming the job, once an hour", async () => {
      registerJob("boom-test", async () => {
        throw new Error("secret detail");
      });
      const run = () => call("POST", "/api/internal/jobs/boom-test", { headers: { "x-cron-secret": SECRET } });
      expect((await run()).status).toBe(500);
      await run();
      const events = await db().select().from(schema.activityEvents).where(eq(schema.activityEvents.event, "system.job_failed")).all();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ actorId: null, link: null, text: "The scheduled job boom-test failed" });
      expect((await mail()).length).toBe(2);
    });

    it("records system.file_export with the audit row, not for a list download", async () => {
      await call("POST", "/api/v1/admin/files/events", { as: TANVIR, body: { kind: "list_downloaded", fileCount: 3 } });
      expect(await db().select().from(schema.activityEvents).all()).toHaveLength(0);
      expect((await call("POST", "/api/v1/admin/files/events", { as: TANVIR, body: { kind: "export_started", fileCount: 3 } })).status).toBe(204);
      const events = await db().select().from(schema.activityEvents).all();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ event: "system.file_export", actorId: TANVIR });
      expect((await mail()).map((m) => m.recipient)).toEqual(["monir@big-matrix.com"]);
    });

    it("housekeeping removes activity events older than 60 days", async () => {
      await db().insert(schema.activityEvents).values([
        { id: "act_old", event: "projects.card_created", text: "t", budgetDeferred: false, createdAt: Date.now() - 61 * 86_400_000 },
        { id: "act_new", event: "projects.card_created", text: "t", budgetDeferred: false, createdAt: Date.now() - 59 * 86_400_000 },
      ]);
      await call("POST", "/api/internal/jobs/housekeeping", { headers: { "x-cron-secret": SECRET } });
      expect((await db().select().from(schema.activityEvents).all()).map((e) => e.id)).toEqual(["act_new"]);
    });
  });
});
