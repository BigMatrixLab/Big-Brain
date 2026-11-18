import type { Http } from "../http";

// The dashboard module's API. Add methods to DashboardApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface DashboardApi {}

export function mockDashboardApi(): DashboardApi {
  return {};
}

export function httpDashboardApi(http: Http): DashboardApi {
  void http;
  return {};
}
