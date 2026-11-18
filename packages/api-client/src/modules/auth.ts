import type { Http } from "../http";

// The auth module's API. Add methods to AuthApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface AuthApi {}

export function mockAuthApi(): AuthApi {
  return {};
}

export function httpAuthApi(http: Http): AuthApi {
  void http;
  return {};
}
