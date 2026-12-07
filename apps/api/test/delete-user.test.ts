import { schema } from "@big-brain/db";
import type { AuditEntry, CardDetail, ExpenseRequest, Page, Person, PersonAccount } from "@big-brain/types";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seeds } from "../src/seed/index";
import { call, db, json, seedModule, sessionFor, userRow } from "./helpers";

// Deleting a person: the row stays as a tombstone, so everything that points at them keeps working and reads
// "Deleted user". Nadia has an expense request (exp_201), open cards and entity membership in the seed.

const TANVIR = "usr_tanvir";
const NADIA = "usr_nadia";
const FARHAN = "usr_farhan";
const NAME = "Nadia Karim";

const remove = (id: string, as = TANVIR) => call("DELETE", `/api/v1/users/${id}`, { as });

beforeAll(async () => {
  for (const [, seed] of seeds) await seedModule(seed);
});

describe("who may delete", () => {
  it("is for Superadmins only, never yourself, and not someone who does not exist", async () => {
    expect((await remove(NADIA, FARHAN)).status).toBe(403);
    expect((await call("DELETE", `/api/v1/users/${NADIA}`)).status).toBe(401);
    expect((await remove("usr_missing")).status).toBe(404);
    const self = await remove(TANVIR);
    expect(self.status).toBe(409);
    expect(((await self.json()) as { error: { message: string } }).error.message).toMatch(/your own account/i);
    // Nothing was written by the refusals.
    expect((await userRow(NADIA))?.status).toBe("active");
  });
});

describe("deleting Nadia", () => {
  let oldCookie = "";
  let cardId = "";

  beforeAll(async () => {
    oldCookie = await sessionFor(NADIA);
    cardId = (await db().select().from(schema.cardAssignees).where(eq(schema.cardAssignees.userId, NADIA)).all())[0]?.cardId ?? "";
    expect(cardId).not.toBe("");
    expect((await call("GET", "/api/v1/me", { cookie: oldCookie })).status).toBe(200);
    expect((await remove(NADIA)).status).toBe(204);
  });

  it("wipes the personal details but keeps the row", async () => {
    const row = await userRow(NADIA);
    expect(row).toMatchObject({ name: "Deleted user", email: `deleted-${NADIA}@deleted.invalid`, title: null, phone: null, avatarFileId: null, passwordHash: null, status: "deactivated" });
    expect(row?.deactivatedBy).toBe("user_deleted");
    expect(await db().select().from(schema.userEntities).where(eq(schema.userEntities.userId, NADIA)).all()).toEqual([]);
    expect(await db().select().from(schema.sessions).where(eq(schema.sessions.userId, NADIA)).all()).toEqual([]);
  });

  it("signs them out and blocks sign-in", async () => {
    expect((await call("GET", "/api/v1/me", { cookie: oldCookie })).status).toBe(401);
  });

  it("drops them from the directory and the accounts list", async () => {
    const people = await json<Person[]>("GET", "/api/v1/people", { as: FARHAN });
    expect(people.some((p) => p.id === NADIA)).toBe(false);
    const accounts = await json<PersonAccount[]>("GET", "/api/v1/users", { as: TANVIR });
    expect(accounts.some((p) => p.id === NADIA)).toBe(false);
    expect((await call("GET", `/api/v1/people/${NADIA}`, { as: FARHAN })).status).toBe(404);
    expect((await call("GET", `/api/v1/users/${NADIA}`, { as: TANVIR })).status).toBe(404);
    // Deleting twice finds nobody.
    expect((await remove(NADIA)).status).toBe(404);
  });

  it("shows Deleted user on the records that point at them", async () => {
    const request = await json<ExpenseRequest>("GET", "/api/v1/expense-requests/exp_201", { as: TANVIR });
    expect(request.requester).toMatchObject({ id: NADIA, name: "Deleted user", role: { name: "Deleted user" } });
    expect(request.requester.avatarUrl).toBeUndefined();

    const card = await json<CardDetail>("GET", `/api/v1/cards/${cardId}`, { as: TANVIR });
    expect(card.assignees.find((a) => a.id === NADIA)).toMatchObject({ name: "Deleted user" });
    expect(JSON.stringify(card)).not.toContain(NAME);
  });

  it("records who deleted them, without keeping their name in the log", async () => {
    const log = await json<Page<AuditEntry>>("GET", "/api/v1/audit-log?limit=100", { as: TANVIR });
    const line = log.items.find((e) => e.action === "person.deleted" && e.target.id === NADIA);
    expect(line).toMatchObject({ actor: { id: TANVIR }, target: { type: "person", label: "Deleted user" } });
    expect(log.items.filter((e) => e.target.type === "person" && e.target.id === NADIA).every((e) => e.target.label === "Deleted user")).toBe(true);
  });

  it("frees the email for a new invite", async () => {
    const roles = await json<{ id: string }[]>("GET", "/api/v1/roles", { as: TANVIR });
    const res = await call("POST", "/api/v1/invites", { as: TANVIR, body: { name: "New Nadia", email: "nadia@big-matrix.com", roleId: roles[0]?.id, level: "member", entityIds: ["lab"] } });
    expect(res.status).toBe(200);
  });
});
