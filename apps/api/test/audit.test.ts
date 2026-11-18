import { beforeAll, describe, expect, it } from "vitest";
import type { AuditEntry, Page } from "@big-brain/types";
import { seed as auditSeed } from "../src/modules/audit/seed";
import { call, json, seedModule, seedPeople } from "./helpers";

const list = (query = "", as = "usr_tanvir") => json<Page<AuditEntry>>("GET", `/api/v1/audit-log${query}`, { as });

describe("audit log", () => {
  beforeAll(async () => {
    await seedPeople();
    await seedModule(auditSeed);
  });

  it("is Superadmin only", async () => {
    for (const as of ["usr_misbah", "usr_farhan"]) {
      expect((await call("GET", "/api/v1/audit-log", { as })).status).toBe(403);
      expect((await call("GET", "/api/v1/audit-log/export", { as })).status).toBe(403);
    }
    expect((await call("GET", "/api/v1/audit-log")).status).toBe(401);
    expect((await call("GET", "/api/v1/audit-log", { as: "usr_monir" })).status).toBe(200);
  });

  it("pages newest first with a cursor and a total", async () => {
    const first = await list("?limit=10");
    expect(first.items).toHaveLength(10);
    expect(first.total).toBeGreaterThanOrEqual(30);
    expect(first.nextCursor).toBeTruthy();
    const times = first.items.map((e) => e.at);
    expect([...times].sort().reverse()).toEqual(times);
    expect(first.items[0]).toMatchObject({ id: "aud_seed_000", action: "finance.record_viewed", actor: { id: "usr_tanvir", name: "Tanvir Hasan" } });
    expect(first.items[0]?.device).toBe("Chrome on Windows");

    const second = await list(`?limit=10&cursor=${encodeURIComponent(first.nextCursor ?? "")}`);
    expect(second.items).toHaveLength(10);
    const seen = new Set(first.items.map((e) => e.id));
    expect(second.items.every((e) => !seen.has(e.id))).toBe(true);
    expect(second.items[0]?.at.localeCompare(times[9] ?? "")).toBeLessThanOrEqual(0);
  });

  it("filters by action, actor, person, q and Dhaka days", async () => {
    const invited = await list("?action=person.invited");
    expect(invited.total).toBe(3);
    expect(invited.items.every((e) => e.action === "person.invited")).toBe(true);

    const byMonir = await list("?actorId=usr_monir&limit=100");
    expect(byMonir.items.length).toBeGreaterThan(0);
    expect(byMonir.items.every((e) => e.actor.id === "usr_monir")).toBe(true);

    const rafi = await list("?personId=usr_rafi");
    expect(rafi.items.map((e) => e.action).sort()).toEqual(["person.entities_changed", "person.level_changed", "person.role_changed"]);

    const q = await list("?q=nadia");
    expect(q.items).toHaveLength(1);
    expect(q.items[0]?.action).toBe("document.viewed");
    expect((await list("?q=tanvir%20hasan")).total).toBeGreaterThan(10);

    // The mock's "now" is 18 Nov 2026 10:30 Dhaka: two entries are from that Dhaka day.
    const day = await list("?from=2026-11-18&to=2026-11-18");
    expect(day.items.map((e) => e.id)).toEqual(["aud_seed_000", "aud_seed_001"]);
    expect((await list("?from=2026-11-17&to=2026-11-17")).items.length).toBeGreaterThan(0);
    expect((await list("?from=2027-01-01")).total).toBe(0);
  });

  it("rejects bad filters", async () => {
    expect((await call("GET", "/api/v1/audit-log?from=2026-11-18&to=2026-11-01", { as: "usr_tanvir" })).status).toBe(400);
    expect((await call("GET", "/api/v1/audit-log?from=yesterday", { as: "usr_tanvir" })).status).toBe(400);
    expect((await call("GET", "/api/v1/audit-log?limit=0", { as: "usr_tanvir" })).status).toBe(400);
  });

  it("exports CSV and audits the export", async () => {
    const before = await list("?action=audit.exported");
    expect(before.total).toBe(0);
    const { csv } = await json<{ csv: string }>("GET", "/api/v1/audit-log/export?action=person.invited", { as: "usr_tanvir" });
    const lines = csv.split("\n");
    expect(lines[0]).toBe("Time (Dhaka),Actor,Action,Target,Details,IP,Device");
    expect(lines).toHaveLength(4);
    expect(lines[1]).toContain("person.invited");

    const after = await list("?action=audit.exported");
    expect(after.total).toBe(1);
    expect(after.items[0]).toMatchObject({ actor: { id: "usr_tanvir" }, target: { type: "audit" }, details: "3 entries exported as CSV" });

    const all = await json<{ csv: string }>("GET", "/api/v1/audit-log/export", { as: "usr_tanvir" });
    expect(all.csv.split("\n").length).toBeGreaterThan(30);
  });
});
