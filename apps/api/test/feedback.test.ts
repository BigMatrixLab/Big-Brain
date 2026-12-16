import type { CardDetail, Project } from "@big-brain/types";
import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { call, db, json, seedModule, seedPeople } from "./helpers";

// "Send feedback": POST /api/v1/feedback adds a card to the To do lane of Big-Matrix OPS Development.

const SUPER = "usr_tanvir";
const ADMIN = "usr_farhan";
const MEMBER = "usr_misbah";
const send = (as: string | undefined, body: unknown) => call("POST", "/api/v1/feedback", { ...(as ? { as } : {}), body });
const ok = { kind: "bug", title: "Save button does nothing", details: "Pressing Save on the card sheet shows no message.", page: "/projects/board/?id=prj_x" };

beforeAll(async () => {
  await seedPeople();
  await seedModule(projectsSeed);
});

describe("feedback", () => {
  it("says it is not set up while the project does not exist", async () => {
    const res = await send(MEMBER, ok);
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { message: string } }).error.message).toContain("Big-Matrix OPS Development");
  });

  it("asks for a signed-in person", async () => {
    expect((await send(undefined, ok)).status).toBe(401);
  });

  describe("with the project", () => {
    let projectId = "";
    beforeAll(async () => {
      // Lower case on purpose: the project is found by name, ignoring case.
      const made = await json<Project>("POST", "/api/v1/projects", { as: SUPER, status: 201, body: { name: "big-matrix ops development", entityIds: ["solutions"], leadId: ADMIN, memberIds: [] } });
      projectId = made.id;
    });

    it("lets a member who is not in the project send feedback, as a card in the To do lane", async () => {
      const res = await send(MEMBER, ok);
      expect(res.status).toBe(201);
      const { ref } = (await res.json()) as { ref: string };
      expect(ref).toMatch(/-1$/);
      const card = await json<CardDetail>("GET", `/api/v1/cards/${ref}`, { as: SUPER });
      expect(card.title).toBe(ok.title);
      expect(card.description).toContain("**Type:** Bug");
      expect(card.description).toContain("Pressing Save on the card sheet");
      expect(card.description).toContain("/projects/board/?id=prj_x");
      expect(card.createdBy.id).toBe(MEMBER);
      const lane = await db().select().from(schema.lists).where(eq(schema.lists.id, card.laneId)).get();
      expect(lane?.name).toMatch(/to[\s-]?do/i);
      expect(card.projectId).toBe(projectId);
    });

    it("lets an Admin and a Superadmin send too, with the next card numbers", async () => {
      expect((await send(ADMIN, { ...ok, kind: "idea", title: "Dark mode for Log Book" })).status).toBe(201);
      expect((await send(SUPER, { ...ok, kind: "other", title: "A note about the sidebar" })).status).toBe(201);
    });

    it("rejects a short title, an unknown kind and long details", async () => {
      expect((await send(ADMIN, { ...ok, title: "hi" })).status).toBe(400);
      expect((await send(ADMIN, { ...ok, kind: "rant" })).status).toBe(400);
      expect((await send(ADMIN, { ...ok, details: "x".repeat(4001) })).status).toBe(400);
    });

    it("allows 5 an hour per person, then asks to wait", async () => {
      // Misbah already sent one above.
      for (let i = 0; i < 4; i++) expect((await send(MEMBER, { ...ok, title: `More feedback ${i}` })).status).toBe(201);
      const res = await send(MEMBER, { ...ok, title: "One too many" });
      expect(res.status).toBe(429);
      // Someone else is not held back by it.
      expect((await send(ADMIN, { ...ok, title: "Admin again" })).status).toBe(201);
    });
  });
});
