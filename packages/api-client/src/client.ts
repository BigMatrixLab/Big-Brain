import type { Entity, Person } from "@big-brain/types";
import { httpGet, type HttpOptions } from "./http";
import { entities, people } from "./mock/fixtures";
import { mockRespond } from "./mock/transport";

export type ApiClientOptions = { mode: "mock" } | ({ mode: "http" } & HttpOptions);

export interface ApiClient {
  readonly mode: ApiClientOptions["mode"];
  entities: {
    list(): Promise<Entity[]>;
  };
  people: {
    list(): Promise<Person[]>;
  };
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  if (options.mode === "mock") {
    return {
      mode: "mock",
      entities: { list: () => mockRespond(() => entities, () => []) },
      people: { list: () => mockRespond(() => people, () => []) },
    };
  }
  return {
    mode: "http",
    entities: { list: () => httpGet<Entity[]>(options, "/v1/entities") },
    people: { list: () => httpGet<Person[]>(options, "/v1/people") },
  };
}
