import type { Http } from "../http";

// The documents module's API. Add methods to DocumentsApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface DocumentsApi {}

export function mockDocumentsApi(): DocumentsApi {
  return {};
}

export function httpDocumentsApi(http: Http): DocumentsApi {
  void http;
  return {};
}
