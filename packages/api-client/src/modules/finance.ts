import type { Http } from "../http";

// The finance module's API. Add methods to FinanceApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface FinanceApi {}

export function mockFinanceApi(): FinanceApi {
  return {};
}

export function httpFinanceApi(http: Http): FinanceApi {
  void http;
  return {};
}
