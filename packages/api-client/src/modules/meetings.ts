import type { Http } from "../http";

// The meetings module's API. Add methods to MeetingsApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface MeetingsApi {}

export function mockMeetingsApi(): MeetingsApi {
  return {};
}

export function httpMeetingsApi(http: Http): MeetingsApi {
  void http;
  return {};
}
