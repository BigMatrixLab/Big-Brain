import { ApiError, isApiErrorBody } from "./errors";

export interface HttpOptions {
  /**
   * Where the API's `/v1/*` and `/auth/*` routes start: the app origin plus
   * `/api`, such as `https://brain.example.com/api` (docs/07-api).
   */
  baseUrl: string;
  fetch?: typeof fetch;
}

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * Appends a module path ("/v1/me", "/auth/sign-in") to the base URL, keeping the
 * base's own path: "https://x.test/api" + "/v1/me" is "https://x.test/api/v1/me".
 * `new URL(path, base)` alone would drop "/api" because the path starts with "/".
 */
export function apiUrl(baseUrl: string, path: string): URL {
  const base = new URL(baseUrl);
  const prefix = base.pathname.replace(/\/+$/, "");
  return new URL(`${prefix}${path.startsWith("/") ? path : `/${path}`}`, base.origin);
}

/** Calls apps/api with the session cookie and turns error responses into ApiError. */
export async function httpRequest<T>(options: HttpOptions, method: HttpMethod, path: string, body?: unknown): Promise<T> {
  const doFetch = options.fetch ?? globalThis.fetch;
  let response: Response;
  try {
    response = await doFetch(apiUrl(options.baseUrl, path), {
      method,
      credentials: "include",
      headers: body === undefined ? { accept: "application/json" } : { accept: "application/json", "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("network_error", "Could not reach Big Brain. Check your connection.", 0);
  }
  const data: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    if (isApiErrorBody(data)) throw ApiError.fromBody(data, response.status);
    throw new ApiError("server_error", "The server could not answer. Try again in a moment.", response.status);
  }
  return data as T;
}

/** A bound HTTP caller handed to each module's http implementation. */
export interface Http {
  /** The API origin, for opening WebSockets (`/ws/*`). */
  readonly baseUrl: string;
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body?: unknown): Promise<T>;
  put<T>(path: string, body?: unknown): Promise<T>;
  patch<T>(path: string, body?: unknown): Promise<T>;
  delete<T>(path: string): Promise<T>;
}

export function bindHttp(options: HttpOptions): Http {
  return {
    baseUrl: options.baseUrl,
    get: (path) => httpRequest(options, "GET", path),
    post: (path, body) => httpRequest(options, "POST", path, body),
    put: (path, body) => httpRequest(options, "PUT", path, body),
    patch: (path, body) => httpRequest(options, "PATCH", path, body),
    delete: (path) => httpRequest(options, "DELETE", path),
  };
}

/** Builds a query string, skipping empty values: qs({ a: 1, b: undefined }) -> "?a=1". */
export function qs(params: Record<string, string | number | boolean | null | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") search.set(key, String(value));
  }
  const out = search.toString();
  return out ? `?${out}` : "";
}
