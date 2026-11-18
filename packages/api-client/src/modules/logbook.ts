import type { Http } from "../http";

// The logbook module's API. Add methods to LogBookApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LogBookApi {}

export function mockLogBookApi(): LogBookApi {
  return {};
}

export function httpLogBookApi(http: Http): LogBookApi {
  void http;
  return {};
}
