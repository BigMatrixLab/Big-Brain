import { Hono } from "hono";
import { registerFileAccess } from "../../common/files";
import { isSuperadmin } from "../../common/permissions";
import type { AppEnv } from "../../env";
import { routes as decisions } from "./routes-decisions";
import { routes as exportsRecord } from "./routes-exports";
import { routes as fundEdit } from "./routes-fund-edit";
import { routes as funds } from "./routes-funds";
import { routes as payroll } from "./routes-payroll";
import { routes as payslips } from "./routes-payslips";
import { routes as personSalary } from "./routes-person-salary";
import { routes as requests } from "./routes-requests";
import { routes as salary } from "./routes-salary";
import { routes as transactions } from "./routes-transactions";

// Routes for the finance module (docs/07-api/README.md, "Finance"). Paths start with /v1 or /auth; mounted under /api.
// Superadmins have full Finance; everyone else only their own expense requests and salary.
export const routes = new Hono<AppEnv>();

routes.route("/", funds);
routes.route("/", fundEdit);
routes.route("/", exportsRecord);
routes.route("/", transactions);
routes.route("/", requests);
routes.route("/", decisions);
routes.route("/", salary);
routes.route("/", payslips);
routes.route("/", payroll);
routes.route("/", personSalary);

// Receipts: the requester and Superadmins read an expense receipt; Superadmins read fund files.
// Registered at import time (common/files.ts); the uploader always passes before these run.

registerFileAccess("expense", async (_c, viewer) => isSuperadmin(viewer));
registerFileAccess("fund", async (_c, viewer) => isSuperadmin(viewer));
