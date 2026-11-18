import type { Entity, Person } from "@big-brain/types";
import type { Http } from "../http";
import { entities, people } from "../mock/fixtures";
import { mockList, mockRead, notFound, viewer } from "../mock/transport";

export interface PeopleApi {
  /** The signed-in person. */
  me(): Promise<Person>;
  list(): Promise<Person[]>;
  get(id: string): Promise<Person>;
  entities(): Promise<Entity[]>;
}

export function mockPeopleApi(): PeopleApi {
  return {
    me: () => mockRead(() => viewer()),
    list: () => mockList(() => people, () => []),
    get: (id) => mockRead(() => people.find((p) => p.id === id) ?? notFound("That person")),
    entities: () => mockList(() => entities, () => []),
  };
}

export function httpPeopleApi(http: Http): PeopleApi {
  return {
    me: () => http.get("/v1/me"),
    list: () => http.get("/v1/people"),
    get: (id) => http.get(`/v1/people/${encodeURIComponent(id)}`),
    entities: () => http.get("/v1/entities"),
  };
}
