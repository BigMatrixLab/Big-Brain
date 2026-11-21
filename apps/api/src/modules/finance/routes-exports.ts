import { financeExportInput } from "@big-brain/validation";
import { Hono } from "hono";
import { notFound } from "../../common/errors";
import { requireLevel } from "../../common/session";
import { parseBody } from "../../common/validate";
import type { AppEnv } from "../../env";
import { auditView, requireFundRow, SUPERADMIN_ONLY } from "./queries";

// Excel and PDF exports are built in the browser from the fund and overview JSON (decision 0005), so the
// server only records them: one audit row, the same action and wording as the CSV export. Superadmin only.
export const routes = new Hono<AppEnv>();

const FORMAT_NAME = { xlsx: "Excel", pdf: "PDF" } as const;

routes.post("/v1/finance/exports", async (c) => {
  const viewer = requireLevel(c, "superadmin", SUPERADMIN_ONLY);
  const input = await parseBody(c, financeExportInput);
  const db = c.var.db;
  const format = FORMAT_NAME[input.format];
  if (input.kind === "fund") {
    const fund = await requireFundRow(db, input.fundId ?? "", notFound);
    await auditView(db, c, viewer, { type: "fund", id: fund.id, label: fund.name }, `Exported the fund sheet for ${fund.name} as ${format}.`);
  } else {
    const { entity = "all", tag = "all", status = "all" } = input;
    const filters = [entity, tag === "all" ? null : tag, status === "all" ? null : status].filter(Boolean).join(", ");
    await auditView(db, c, viewer, { type: "fund", id: "overview", label: "Finance overview" }, `Exported the finance overview as ${format} (${filters}).`);
  }
  return c.body(null, 204);
});
