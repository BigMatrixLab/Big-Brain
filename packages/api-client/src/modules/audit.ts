import type { Http } from "../http";

// The audit module's API. Add methods to AuditApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface AuditApi {}

export function mockAuditApi(): AuditApi {
  return {};
}

export function httpAuditApi(http: Http): AuditApi {
  void http;
  return {};
}
