import type { Http } from "../http";

// The chat module's API. Add methods to ChatApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ChatApi {}

export function mockChatApi(): ChatApi {
  return {};
}

export function httpChatApi(http: Http): ChatApi {
  void http;
  return {};
}
