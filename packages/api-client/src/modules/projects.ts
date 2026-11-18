import type { Http } from "../http";

// The projects module's API. Add methods to ProjectsApi, then implement them in both
// the mock (in-memory, using ../mock/transport helpers) and http versions.

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ProjectsApi {}

export function mockProjectsApi(): ProjectsApi {
  return {};
}

export function httpProjectsApi(http: Http): ProjectsApi {
  void http;
  return {};
}
