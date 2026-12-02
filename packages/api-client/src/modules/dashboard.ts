import type { EntityDashboard, EntityDashboardQuery, HomeSummary } from "@big-brain/types";
import type { Http } from "../http";
import { qs } from "../http";

export { dueAtFromDay, daysUntil, mockLogBookState } from "./dashboard-mock-data";
export { projectStatus, mockDashboardApi } from "./dashboard-mock";

export interface DashboardApi {
  /** Home for the signed-in person: my cards, this week's log, meetings, unread count, approvals (Superadmin). */
  home(): Promise<HomeSummary>;
  /** The entity dashboard. Admins and Superadmins; finance, approvals and documents only for Superadmins. */
  entity(query?: EntityDashboardQuery): Promise<EntityDashboard>;
}

// ---------- HTTP ----------

export function httpDashboardApi(http: Http): DashboardApi {
  return {
    home: () => http.get("/v1/me/home"),
    entity: (query = {}) => http.get(`/v1/dashboard${qs({ entity: query.entity ?? "all" })}`),
  };
}
