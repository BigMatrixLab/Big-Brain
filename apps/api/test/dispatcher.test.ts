import { env, runInDurableObject } from "cloudflare:test";
import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { mailAllowed, type Dispatcher } from "../src/durable/dispatcher";
import { db } from "./helpers";

async function queueEmail(id: string): Promise<void> {
  const now = Date.now();
  await db().insert(schema.outbox).values({
    id,
    channel: "email",
    recipient: "someone@example.com",
    payload: { subject: "Hello", text: "Body" },
    status: "pending",
    nextAttemptAt: now - 1,
    createdAt: now,
  });
}

describe("dispatcher", () => {
  it("keeps email unsent with a reason in production when no Brevo key is set", async () => {
    await queueEmail("out_prod_nokey");
    const stub = env.DISPATCHER.get(env.DISPATCHER.idFromName("prod-test"));
    await runInDurableObject(stub, async (instance: Dispatcher) => {
      const e = (instance as unknown as { env: typeof env }).env;
      e.ENVIRONMENT = "production";
      e.BREVO_API_KEY = undefined;
      await instance.alarm();
      e.ENVIRONMENT = "test";
    });
    const row = await db().select().from(schema.outbox).where(eq(schema.outbox.id, "out_prod_nokey")).get();
    expect(row?.status).toBe("pending");
    expect(row?.sentAt).toBeNull();
    expect(row?.lastError).toMatch(/BREVO_API_KEY is not set/);
  });

  it("matches MAIL_ALLOWLIST addresses and @domains, case-insensitively", () => {
    expect(mailAllowed(undefined, "a@x.com")).toBe(true);
    expect(mailAllowed("", "a@x.com")).toBe(true);
    expect(mailAllowed("me@gmail.com, @team.org", "ME@gmail.com")).toBe(true);
    expect(mailAllowed("me@gmail.com, @team.org", "anyone@team.org")).toBe(true);
    expect(mailAllowed("me@gmail.com, @team.org", "tanvir@big-matrix.com")).toBe(false);
  });

  it("skips email to addresses outside MAIL_ALLOWLIST, with the reason", async () => {
    await queueEmail("out_not_allowed");
    const stub = env.DISPATCHER.get(env.DISPATCHER.idFromName("allow-test"));
    await runInDurableObject(stub, async (instance: Dispatcher) => {
      const e = (instance as unknown as { env: typeof env }).env;
      e.MAIL_ALLOWLIST = "me@gmail.com";
      await instance.alarm();
      e.MAIL_ALLOWLIST = undefined;
    });
    const row = await db().select().from(schema.outbox).where(eq(schema.outbox.id, "out_not_allowed")).get();
    expect(row?.status).toBe("skipped");
    expect(row?.lastError).toMatch(/MAIL_ALLOWLIST/);
  });

  it("marks email sent in development without a key (it shows in /api/dev/mail)", async () => {
    await queueEmail("out_dev_nokey");
    const stub = env.DISPATCHER.get(env.DISPATCHER.idFromName("dev-test"));
    await runInDurableObject(stub, async (instance: Dispatcher) => {
      await instance.alarm();
    });
    const row = await db().select().from(schema.outbox).where(eq(schema.outbox.id, "out_dev_nokey")).get();
    expect(row?.status).toBe("sent");
  });
});
