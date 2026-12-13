import type { Hono } from "hono";
import type { AppEnv } from "../env";
import { routes as audit } from "./audit/routes";
import { routes as auth } from "./auth/routes";
import { routes as chat } from "./chat/routes";
import { routes as clips } from "./clips/routes";
import { routes as dashboards } from "./dashboards/routes";
import { routes as dev } from "./dev/routes";
import { routes as documents } from "./documents/routes";
import { routes as files } from "./files/routes";
import { routes as jobs } from "./jobs/routes";
import { routes as finance } from "./finance/routes";
import { routes as fundTracker } from "./fund-tracker/routes";
import { routes as fundTrackerAccess } from "./fund-tracker/routes-access";
import { routes as fundTrackerDetail } from "./fund-tracker/routes-detail";
import { routes as leave } from "./leave/routes";
import { routes as leaveAdmin } from "./leave/routes-admin";
import { routes as leaveDecide } from "./leave/routes-decide";
import { routes as logbook } from "./logbook/routes";
import { routes as meetings } from "./meetings/routes";
import { routes as notifications } from "./notifications/routes";
import { routes as people } from "./people/routes";
import { routes as projects } from "./projects/routes";
import { routes as roles } from "./roles/routes";
import { routes as search } from "./search/routes";
import { routes as voice } from "./voice/routes";

/** Every module's routes, mounted under /api. Paths inside start with /v1 or /auth. */
export const apiModules: Hono<AppEnv>[] = [auth, people, roles, files, projects, chat, clips, meetings, leave, leaveDecide, leaveAdmin, logbook, finance, fundTracker, fundTrackerDetail, fundTrackerAccess, documents, notifications, dashboards, search, audit, voice, jobs, dev];
