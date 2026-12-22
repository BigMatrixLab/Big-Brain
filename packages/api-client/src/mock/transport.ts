import type { Level, Person } from "@big-brain/types";
import { ApiError } from "../errors";
import { people } from "./fixtures";
import { getMockSettings } from "./scenario";

/*
 * Building blocks for module mocks. They behave like the real API: a delay,
 * the scenario switch, and the same permission errors the server returns.
 */

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function begin(): Promise<void> {
  const { scenario, delayMs } = getMockSettings();
  if (delayMs > 0) await wait(delayMs);
  if (scenario === "error") {
    throw new ApiError("server_error", "The server could not answer. Try again in a moment.", 500);
  }
}

/** A list or collection read. The "empty" scenario returns `empty()`. */
export async function mockList<T>(data: () => T, empty: () => T): Promise<T> {
  await begin();
  return structuredClone(getMockSettings().scenario === "empty" ? empty() : data());
}

/** @deprecated Use mockList. Kept for the first scaffold page. */
export const mockRespond = mockList;

/** A single-record read. Not affected by the "empty" scenario. */
export async function mockRead<T>(data: () => T): Promise<T> {
  await begin();
  return structuredClone(data());
}

/**
 * A read the app shell needs before any page renders (the session and the
 * signed-in person). It waits like other calls but ignores the "empty" and
 * "error" scenarios, so those scenarios show each page's own states instead
 * of failing the whole shell.
 */
export async function mockShellRead<T>(data: () => T): Promise<T> {
  const { delayMs } = getMockSettings();
  if (delayMs > 0) await wait(delayMs);
  return structuredClone(data());
}

/** A write. `run` may mutate module state and returns the response body. */
export async function mockWrite<T>(run: () => T): Promise<T> {
  await begin();
  return structuredClone(run());
}

/** The person the mock API treats as signed in. */
export function viewer(): Person {
  const { viewerId } = getMockSettings();
  return people.find((p) => p.id === viewerId) ?? (people[1] as Person);
}

const RANK: Record<Level, number> = { member: 0, admin: 1, superadmin: 2 };

export function hasLevel(min: Level, who: Person = viewer()): boolean {
  return RANK[who.level] >= RANK[min];
}

/** Throws the API's forbidden error unless the viewer has at least `min`. */
export function requireLevel(min: Level, message = "You do not have access to this."): void {
  if (!hasLevel(min)) throw new ApiError("forbidden", message, 403);
}

export function notFound(what = "That item"): never {
  throw new ApiError("not_found", `${what} was not found. It may have been removed.`, 404);
}

export function invalid(message: string, details: Record<string, unknown> = {}): never {
  throw new ApiError("invalid_input", message, 400, details);
}

export function conflict(message: string, details: Record<string, unknown> = {}): never {
  throw new ApiError("conflict", message, 409, details);
}

/** Random id with a prefix, like the API's ids. */
export function newId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 12)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
