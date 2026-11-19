import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApiClient } from "../client";
import { resetMockSettings, setMockSettings } from "../mock/scenario";
import { auditToCsv, filterAudit, resetAuditMock } from "./audit";
import { resetPeopleMock } from "./people";

const api = createApiClient({ mode: "mock" });

beforeEach(() => {
  resetAuditMock();
  resetPeopleMock();
  setMockSettings({ scenario: "normal", delayMs: 0, viewerId: "usr_tanvir" });
});

afterEach(() => resetMockSettings());

describe("audit log", () => {
  it("is for Superadmins only", async () => {
    setMockSettings({ viewerId: "usr_farhan" });
    await expect(api.audit.list()).rejects.toMatchObject({ code: "forbidden" });
    await expect(api.audit.export()).rejects.toMatchObject({ code: "forbidden" });
    setMockSettings({ viewerId: "usr_misbah" });
    await expect(api.audit.list()).rejects.toMatchObject({ code: "forbidden" });
  });

  it("pages newest first with a cursor", async () => {
    const first = await api.audit.list({ limit: 10 });
    expect(first.items).toHaveLength(10);
    expect(first.total).toBeGreaterThan(20);
    const times = first.items.map((e) => e.at);
    expect([...times].sort().reverse()).toEqual(times);
    const second = await api.audit.list({ limit: 10, cursor: first.nextCursor! });
    expect(second.items[0]?.id).not.toBe(first.items[0]?.id);
    expect(second.items[0]!.at <= first.items[9]!.at).toBe(true);
  });

  it("filters by action, actor, search and Dhaka dates", async () => {
    const all = (await api.audit.list({ limit: 100 })).items;
    const invites = filterAudit(all, { action: "person.invited" });
    expect(invites.length).toBeGreaterThan(0);
    expect(invites.every((e) => e.action === "person.invited")).toBe(true);
    expect(filterAudit(all, { actorId: "usr_monir" }).every((e) => e.actor.id === "usr_monir")).toBe(true);
    expect(filterAudit(all, { q: "jamal" }).length).toBeGreaterThan(0);
    // FIXTURE_NOW is Wed 18 Nov 2026, 10:30 in Dhaka.
    const today = filterAudit(all, { from: "2026-11-18", to: "2026-11-18" });
    expect(today.length).toBeGreaterThan(0);
    await expect(api.audit.list({ from: "2026-11-20", to: "2026-11-01" })).rejects.toMatchObject({ code: "invalid_input" });
  });

  it("exports CSV and audits the export", async () => {
    const csv = await api.audit.export({ action: "person.invited" });
    const lines = csv.split("\n");
    expect(lines[0]).toBe("Time (Dhaka),Actor,Action,Target,Details,IP,Device");
    expect(lines.length).toBeGreaterThan(1);
    const [latest] = (await api.audit.list()).items;
    expect(latest).toMatchObject({ action: "audit.exported", actor: { id: "usr_tanvir" } });
  });

  it("quotes CSV cells that hold commas or quotes", () => {
    const csv = auditToCsv([
      {
        id: "a",
        at: "2026-11-18T04:30:00Z",
        actor: { id: "usr_tanvir", name: "Tanvir Hasan", role: { id: "r", name: "COO", color: "#0e7490", defaultLevel: "superadmin" } },
        action: "person.invited",
        target: { type: "person", id: "p", label: "Rahman, Ayesha" },
        details: 'Said "hello"',
        ip: "1.1.1.1",
        device: "Chrome on Windows",
      },
    ]);
    expect(csv.split("\n")[1]).toBe('"Wed 18 Nov 2026, 10:30 AM",Tanvir Hasan,person.invited,"Rahman, Ayesha","Said ""hello""",1.1.1.1,Chrome on Windows');
  });

  it("returns an empty page in the empty scenario", async () => {
    setMockSettings({ scenario: "empty" });
    await expect(api.audit.list()).resolves.toEqual({ items: [], nextCursor: null, total: 0 });
  });
});
