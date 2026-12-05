import { env } from "cloudflare:test";
import { schema } from "@big-brain/db";
import { dhakaDayKey } from "@big-brain/shared";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seeds } from "../src/seed/index";
import { call, db, seedModule, sessionFor } from "./helpers";

// Superadmin activity events from the people, auth and roles modules (feature-plan.md, Notifications).

const SECRET = "test-cron-secret";
const TANVIR = "usr_tanvir";

beforeAll(async () => {
  (env as { CRON_SECRET?: string }).CRON_SECRET = SECRET;
  for (const [, seed] of seeds) await seedModule(seed);
});

const rows = (event: string) => db().select().from(schema.activityEvents).where(eq(schema.activityEvents.event, event)).all();
const total = async () => (await db().select().from(schema.activityEvents).all()).length;
const post = (path: string, as: string, body?: unknown) => call("POST", path, { as, body });

describe("people activity events", () => {
  it("records an invite, and a resend, but not a failed or forbidden one", async () => {
    const input = { name: "Lina Das", email: "lina@big-matrix.com", roleId: "role_designer", level: "member", entityIds: ["solutions"] };
    const before = await total();
    expect((await post("/api/v1/invites", "usr_farhan", input)).status).toBe(403);
    expect((await post("/api/v1/invites", TANVIR, { ...input, roleId: "role_none" })).status).toBe(400);
    expect(await total()).toBe(before);

    const res = await post("/api/v1/invites", TANVIR, input);
    expect(res.status).toBe(200);
    const person = (await res.json()) as { id: string };
    const [row, ...extra] = await rows("people.invite_sent");
    expect(extra).toHaveLength(0);
    expect(row).toMatchObject({ actorId: TANVIR, text: "invited Lina Das as a Designer (Member)", place: "People", link: `/people/view/?id=${person.id}` });

    expect((await post(`/api/v1/invites/${person.id}/resend`, "usr_farhan")).status).toBe(403);
    expect((await post("/api/v1/invites/usr_nadia/resend", TANVIR)).status).toBe(409);
    expect(await rows("people.invite_sent")).toHaveLength(1);
    expect((await post(`/api/v1/invites/${person.id}/resend`, TANVIR)).status).toBe(200);
    expect(await rows("people.invite_sent")).toHaveLength(2);
  });

  it("records the invite being accepted by the new person, not on failure", async () => {
    const profile = { displayName: "Ruma B." };
    expect((await call("POST", "/api/v1/invites/accept", { body: { token: "demo-invite", password: "short", profile } })).status).toBe(400);
    expect(await rows("people.invite_accepted")).toHaveLength(0);
    expect((await call("POST", "/api/v1/invites/accept", { body: { token: "demo-invite", password: "a-long-new-passphrase-1", profile } })).status).toBe(200);
    const [row, ...extra] = await rows("people.invite_accepted");
    expect(extra).toHaveLength(0);
    expect(row).toMatchObject({ actorId: "usr_ruma", text: "accepted the invite", link: "/people/view/?id=usr_ruma" });
    expect((await call("POST", "/api/v1/invites/accept", { body: { token: "demo-invite", password: "a-long-new-passphrase-1", profile } })).status).toBe(404);
    expect(await rows("people.invite_accepted")).toHaveLength(1);
  });

  it("records a role change and a level change, but not a no-op, a failure or a forbidden call", async () => {
    const path = "/api/v1/users/usr_nadia/role";
    expect((await call("PATCH", path, { as: "usr_farhan", body: { level: "admin" } })).status).toBe(403);
    expect((await call("PATCH", path, { as: TANVIR, body: { roleId: "role_none" } })).status).toBe(400);
    expect((await call("PATCH", path, { as: TANVIR, body: { level: "member" } })).status).toBe(200);
    expect(await rows("people.role_changed")).toHaveLength(0);

    expect((await call("PATCH", path, { as: TANVIR, body: { level: "admin" } })).status).toBe(200);
    expect((await call("PATCH", path, { as: TANVIR, body: { roleId: "role_designer" } })).status).toBe(200);
    const list = (await rows("people.role_changed")).sort((a, b) => a.createdAt - b.createdAt);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ actorId: TANVIR, text: "changed Nadia Karim's level from Member to Admin", link: "/people/view/?id=usr_nadia" });
    expect(list[1]?.text).toMatch(/^changed Nadia Karim's role from .+ to Designer$/);
  });

  it("records a deactivation, not a refused one", async () => {
    expect((await post("/api/v1/users/usr_imran/deactivate", "usr_farhan")).status).toBe(403);
    expect((await post("/api/v1/users/usr_tanvir/deactivate", TANVIR)).status).toBe(409);
    expect(await rows("people.account_deactivated")).toHaveLength(0);
    expect((await post("/api/v1/users/usr_imran/deactivate", TANVIR)).status).toBe(200);
    const [row, ...extra] = await rows("people.account_deactivated");
    expect(extra).toHaveLength(0);
    expect(row).toMatchObject({ actorId: TANVIR, text: "deactivated Imran Hossain's account", place: "People" });
    expect((await post("/api/v1/users/usr_imran/deactivate", TANVIR)).status).toBe(200);
    expect(await rows("people.account_deactivated")).toHaveLength(1);
  });

  it("records offboarding started (scheduled) and finished (now and by the job)", async () => {
    const tomorrow = dhakaDayKey(Date.now() + 86_400_000);
    expect((await post("/api/v1/users/usr_rafi/offboard", "usr_farhan", { deactivateOn: tomorrow })).status).toBe(403);
    expect((await post("/api/v1/users/usr_tanvir/offboard", TANVIR, {})).status).toBe(409);
    expect((await post("/api/v1/users/usr_rafi/offboard", TANVIR, { deactivateOn: "2020-01-01" })).status).toBe(400);
    expect(await rows("people.offboarding_started")).toHaveLength(0);

    expect((await post("/api/v1/users/usr_rafi/offboard", TANVIR, { deactivateOn: tomorrow })).status).toBe(200);
    const [started, ...extra] = await rows("people.offboarding_started");
    expect(extra).toHaveLength(0);
    expect(started).toMatchObject({ actorId: TANVIR, link: "/people/view/?id=usr_rafi" });
    expect(started?.text).toMatch(/^started offboarding for Rafiul Islam, last working day /);
    expect(await rows("people.offboarding_finished")).toHaveLength(0);

    // The job finishes it: no actor.
    const job = await call("POST", "/api/internal/jobs/scheduled-deactivations?force=1", { headers: { "x-cron-secret": SECRET } });
    expect(job.status).toBe(200);
    const finished = await rows("people.offboarding_finished");
    expect(finished).toHaveLength(1);
    expect(finished[0]).toMatchObject({ actorId: null, link: "/people/view/?id=usr_rafi" });
    expect(finished[0]?.text).toMatch(/^finished offboarding for Rafiul Islam/);

    // Offboarding with no last day finishes at once, by the Superadmin.
    expect((await post("/api/v1/users/usr_karim/offboard", TANVIR, {})).status).toBe(200);
    const now = (await rows("people.offboarding_finished")).find((r) => r.actorId === TANVIR);
    expect(now?.text).toMatch(/^finished offboarding for Abdul Karim/);
  });

  it("records a password reset request for an active person, and nothing for unknown emails", async () => {
    expect((await call("POST", "/api/auth/forgot-password", { body: { email: "nobody@big-matrix.com" } })).status).toBe(200);
    expect((await call("POST", "/api/auth/forgot-password", { body: { email: "not-an-email" } })).status).toBe(400);
    expect(await rows("people.password_reset_requested")).toHaveLength(0);
    expect((await call("POST", "/api/auth/forgot-password", { body: { email: "tahmina@big-matrix.com" } })).status).toBe(200);
    const [row, ...extra] = await rows("people.password_reset_requested");
    expect(extra).toHaveLength(0);
    expect(row).toMatchObject({ actorId: "usr_tahmina", text: "asked for a password reset", link: "/people/view/?id=usr_tahmina" });
    expect(JSON.stringify(row)).not.toMatch(/token/i);
    // Within the cooldown nothing new is sent or recorded.
    await call("POST", "/api/auth/forgot-password", { body: { email: "tahmina@big-matrix.com" } });
    expect(await rows("people.password_reset_requested")).toHaveLength(1);
  });

  it("records a 2FA reset, not a forbidden or empty one", async () => {
    expect((await post("/api/v1/users/usr_tahmina/reset-2fa", "usr_farhan")).status).toBe(403);
    expect((await post("/api/v1/users/usr_misbah/reset-2fa", TANVIR)).status).toBe(409);
    expect(await rows("people.two_factor_reset")).toHaveLength(0);
    expect((await post("/api/v1/users/usr_tahmina/reset-2fa", TANVIR)).status).toBe(200);
    const [row, ...extra] = await rows("people.two_factor_reset");
    expect(extra).toHaveLength(0);
    expect(row).toMatchObject({ actorId: TANVIR, text: "reset 2FA for Tahmina Akter", link: "/people/view/?id=usr_tahmina" });
  });

  it("does not record role definition edits (they change no one's role)", async () => {
    const cookie = await sessionFor(TANVIR);
    const before = await total();
    await call("POST", "/api/v1/roles", { cookie, body: { name: "Tester", color: "#336699", defaultLevel: "member" } });
    expect(await total()).toBe(before);
  });
});
