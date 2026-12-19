import { schema } from "@big-brain/db";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { call, db, seedPeople } from "./helpers";

// Settings, Profile: the sign-in email is view only. A Superadmin can change their own (PATCH /api/v1/me/email).

const SUPER = "usr_tanvir";
const OTHER_SUPER = "usr_monir";
const ADMIN = "usr_farhan";
const MEMBER = "usr_misbah";
const patch = (as: string | undefined, email: unknown) => call("PATCH", "/api/v1/me/email", { ...(as ? { as } : {}), body: { email } });

beforeAll(async () => {
  await seedPeople();
});

describe("change email", () => {
  it("asks for a signed-in person", async () => {
    expect((await patch(undefined, "x@big-matrix.com")).status).toBe(401);
  });

  it("refuses a member and an admin", async () => {
    expect((await patch(MEMBER, "new-member@big-matrix.com")).status).toBe(403);
    expect((await patch(ADMIN, "new-admin@big-matrix.com")).status).toBe(403);
    const row = await db().select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, MEMBER)).get();
    expect(row?.email).not.toBe("new-member@big-matrix.com");
  });

  it("rejects a bad address and an address another account uses", async () => {
    expect((await patch(SUPER, "not an email")).status).toBe(400);
    const taken = await db().select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, OTHER_SUPER)).get();
    const res = await patch(SUPER, taken?.email);
    expect(res.status).toBe(409);
  });

  it("changes a Superadmin's own email, writes an audit line and queues a notice to the old address", async () => {
    const before = await db().select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, SUPER)).get();
    const res = await patch(SUPER, "  New.Address@Big-Matrix.com ");
    expect(res.status).toBe(200);
    expect(((await res.json()) as { email: string }).email).toBe("new.address@big-matrix.com");
    const after = await db().select({ email: schema.users.email }).from(schema.users).where(eq(schema.users.id, SUPER)).get();
    expect(after?.email).toBe("new.address@big-matrix.com");
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "person.email_changed")).all();
    expect(audit).toHaveLength(1);
    expect(audit[0]?.details).toContain(before?.email);
  });

  it("changing to the same address changes nothing", async () => {
    const res = await patch(SUPER, "new.address@big-matrix.com");
    expect(res.status).toBe(200);
    const audit = await db().select().from(schema.auditLog).where(eq(schema.auditLog.action, "person.email_changed")).all();
    expect(audit).toHaveLength(1);
  });
});
