import { env } from "cloudflare:test";
import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seeds } from "../src/seed/index";
import { call, db, seedModule } from "./helpers";

const SECRET = "test-cron-secret";

describe("scheduled jobs", () => {
  beforeAll(async () => {
    (env as { CRON_SECRET?: string }).CRON_SECRET = SECRET;
    for (const [, seed] of seeds) await seedModule(seed);
  });

  it("hides the job route without the secret", async () => {
    const res = await call("POST", "/api/internal/jobs/housekeeping", { headers: { "x-cron-secret": "wrong" } });
    expect(res.status).toBe(404);
  });

  it("emails each person with missing Log Book weeks once", async () => {
    const first = await call("POST", "/api/internal/jobs/logbook-reminder", { headers: { "x-cron-secret": SECRET } });
    expect(first.status).toBe(200);
    const body = (await first.json()) as { people: number; weeks: number };
    expect(body.people).toBeGreaterThan(0);
    const reminders = await db().select().from(schema.logbookReminders).all();
    expect(reminders.length).toBe(body.weeks);
    expect(reminders.some((r) => r.userId === "usr_monir")).toBe(false);
    const again = (await (await call("POST", "/api/internal/jobs/logbook-reminder", { headers: { "x-cron-secret": SECRET } })).json()) as { people: number };
    expect(again.people).toBe(0);
    const mail = await db().select().from(schema.outbox).where(eq(schema.outbox.channel, "email")).all();
    expect(mail.length).toBeGreaterThanOrEqual(body.people);
  });

  it("runs the other jobs", async () => {
    for (const job of ["meeting-reminders", "card-due?force=1", "housekeeping"]) {
      const res = await call("POST", `/api/internal/jobs/${job}`, { headers: { "x-cron-secret": SECRET } });
      expect(res.status, job).toBe(200);
    }
  });
});
