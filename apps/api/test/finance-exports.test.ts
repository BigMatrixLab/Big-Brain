import { schema } from "@big-brain/db";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { seed as financeSeed } from "../src/modules/finance/seed";
import { seed as projectsSeed } from "../src/modules/projects/seed";
import { clock } from "../src/modules/finance/rules";
import { call, db, seedModule, seedPeople } from "./helpers";

// Finance v2 phase 5 (docs/01-product/finance-v2-plan.md, section 3): Excel and PDF exports are built in the
// browser, so POST /v1/finance/exports only records them in the audit log. Superadmin only.

const TANVIR = "usr_tanvir"; // Superadmin
const FARHAN = "usr_farhan"; // Admin
const MISBAH = "usr_misbah"; // Member, not on any fund
const NADIA = "usr_nadia"; // Member, an RA on the HealthTech grant (the outsider to Finance records)
const HT = "fund_lab_healthtech";

const record = (body: unknown, as?: string) => call("POST", "/api/v1/finance/exports", { as, body });

async function exportRows(actorId: string) {
  return db()
    .select()
    .from(schema.auditLog)
    .where(and(eq(schema.auditLog.action, "finance.record_viewed"), eq(schema.auditLog.actorId, actorId)))
    .all();
}

beforeAll(async () => {
  clock.now = () => Date.parse("2026-11-18T04:30:00Z");
  await seedPeople();
  await seedModule(projectsSeed);
  await seedModule(financeSeed);
});

describe("POST /v1/finance/exports", () => {
  it("records a fund sheet export for a Superadmin", async () => {
    const res = await record({ kind: "fund", format: "xlsx", fundId: HT }, TANVIR);
    expect(res.status).toBe(204);
    const rows = await exportRows(TANVIR);
    const row = rows.find((r) => r.details === "Exported the fund sheet for HealthTech - Remote Patient Monitoring as Excel.");
    expect(row).toMatchObject({ targetType: "fund", targetId: HT });
  });

  it("records an overview export with its filters", async () => {
    expect((await record({ kind: "overview", format: "pdf", entity: "lab", tag: "lab_grant", status: "active" }, TANVIR)).status).toBe(204);
    expect((await record({ kind: "overview", format: "xlsx" }, TANVIR)).status).toBe(204);
    const details = (await exportRows(TANVIR)).map((r) => r.details);
    expect(details).toContain("Exported the finance overview as PDF (lab, lab_grant, active).");
    expect(details).toContain("Exported the finance overview as Excel (all).");
  });

  it("refuses Admins, Members and an RA on the fund, and records nothing for them", async () => {
    for (const as of [FARHAN, MISBAH, NADIA]) {
      expect((await record({ kind: "fund", format: "pdf", fundId: HT }, as)).status).toBe(403);
      expect((await record({ kind: "overview", format: "xlsx" }, as)).status).toBe(403);
      expect(await exportRows(as)).toHaveLength(0);
    }
    expect((await record({ kind: "overview", format: "xlsx" })).status).toBe(401);
  });

  it("checks the input and the fund", async () => {
    expect((await record({ kind: "fund", format: "xlsx" }, TANVIR)).status).toBe(400);
    expect((await record({ kind: "overview", format: "docx" }, TANVIR)).status).toBe(400);
    expect((await record({ kind: "overview", format: "pdf", tag: "grant" }, TANVIR)).status).toBe(400);
    expect((await record({ kind: "fund", format: "pdf", fundId: "fund_missing" }, TANVIR)).status).toBe(404);
  });
});
