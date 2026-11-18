import type { Http } from "../http";

// The notifications module's API. Add methods to NotificationsApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface NotificationsApi {}

export function mockNotificationsApi(): NotificationsApi {
  return {};
}

export function httpNotificationsApi(http: Http): NotificationsApi {
  void http;
  return {};
}
