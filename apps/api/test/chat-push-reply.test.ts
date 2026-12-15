import { schema } from "@big-brain/db";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as chatSeed } from "../src/modules/chat/seed";
import { db, json, seedModule, seedPeople } from "./helpers";

/* Reply buttons on a chat push: which notifications carry them. usr_misbah and usr_nadia share a DM. */

beforeAll(async () => {
  await seedPeople();
  await seedModule(chatSeed);
});

const send = (as: string, body: Record<string, unknown>) => json("POST", "/api/v1/conversations/dm_misbah_nadia/messages", { as, body });

async function pushTo(user: string, containing: string) {
  const rows = await db().select().from(schema.outbox).where(and(eq(schema.outbox.channel, "push"), eq(schema.outbox.recipient, user))).all();
  return rows.map((r) => r.payload as { body: string; reply?: { conversationId: string; replies: string[] } }).find((p) => p.body.includes(containing));
}

describe("chat push reply buttons", () => {
  it("adds the conversation and two quick answers to a direct message", async () => {
    await send("usr_misbah", { text: "Are you free for a call RPLYQ1?" });
    expect((await pushTo("usr_nadia", "RPLYQ1"))?.reply).toEqual({ conversationId: "dm_misbah_nadia", replies: ["Yes", "No"] });
  });

  it("picks answers from the text", async () => {
    await send("usr_misbah", { text: "Thanks RPLYQ2" });
    expect((await pushTo("usr_nadia", "RPLYQ2"))?.reply?.replies).toEqual(["You're welcome", "Anytime"]);
  });
});
