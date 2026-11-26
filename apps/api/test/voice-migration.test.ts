import { env } from "cloudflare:test";
import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import migration from "../../../database/migrations/0009_voice_channels.sql?raw";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { db, seedModule, seedPeople } from "./helpers";

/*
 * The data step of migration 0009: one voice channel per project, safe to run again.
 * The test schema already has the new columns, so only the INSERT runs here.
 */

const insert = migration
  .split("--> statement-breakpoint")
  .map((s) => s.trim())
  .find((s) => s.includes("INSERT INTO `voice_rooms`"));

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
});

describe("Migration 0009: voice channels for projects", () => {
  it("makes one voice channel per project, by project name, and adds none when run again", async () => {
    if (!insert) throw new Error("No INSERT in 0009_voice_channels.sql");
    await env.DB.prepare(insert).run();
    await env.DB.prepare(insert).run();
    const rows = await db().select().from(schema.voiceRooms).where(eq(schema.voiceRooms.kind, "lounge")).all();
    const sorted = [...rows].sort((a, b) => a.position - b.position);
    expect(sorted.map((r) => [r.name, r.projectId, r.entityScope, r.position])).toEqual([
      ["Bangla NLP Corpus", "prj_bangla_nlp", "lab", 0],
      ["Ledger Mobile", "prj_ledger", "solutions", 1],
      ["Monsoon Sensors", "prj_monsoon", "lab", 2],
      ["Scriptor", "prj_scriptor", "solutions", 3],
      ["Website Refresh", "prj_website", "solutions", 4],
    ]);
    for (const r of rows) {
      expect(r.id).toMatch(/^lng_[0-9a-f]{24}$/);
      expect(r).toMatchObject({ enabled: true, mode: "voice", conversationId: null, deletedAt: null });
      expect(r.createdAt).toBeGreaterThan(Date.parse("2026-01-01"));
    }
  });
});
